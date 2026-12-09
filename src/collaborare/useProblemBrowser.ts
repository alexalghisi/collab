import { Linking } from 'react-native';
import { useEffect, useMemo, useState } from 'react';
import { editorRunProgram } from '../code/editorRun';
import { runOnHostedCompiler } from '../code/hostedRun';
import type { SharedCodeDocument } from '../code/SharedCodeDocument';
import { SIGNALING_URL } from '../signaling/config';
import { runProblemExamples, type ExampleVerdict } from './examples';
import { submitHandoffUrl, type SubmitOutcome } from './handoff';
import {
  CATEGORY_ALL,
  CATEGORY_OLYMPIAD,
  filterProblems,
  olympiadGrades,
  olympiadLevels,
  problemCategories,
} from './filter';
import {
  firstExampleInput,
  problemStarter,
  shouldConfirmOverwrite,
  starterLanguage,
} from './starter';
import { problemPageUrl } from './types';
import { randomProblem, stepProblem, visibleProblemSlug, type ProblemSyncState } from './sync';
import type { ProblemListQuery, SharedExampleRun } from '../signaling/events';
import { useProblemCatalog } from './useProblemCatalog';

export interface ProblemBrowserSession {
  readonly problemSync: ProblemSyncState;
  readonly isHost: boolean;
  readonly code: SharedCodeDocument | null;
  chooseProblem: (slug: string) => void;
  setProblemQuery: (query: ProblemListQuery) => void;
  shareExamples: (examples: Omit<SharedExampleRun, 'byName' | 'at'> | null) => void;
  setFollowHost: (follow: boolean) => void;
}

async function copyToClipboard(text: string): Promise<boolean> {
  if (!text || typeof navigator === 'undefined' || !navigator.clipboard) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function useProblemBrowser(session: ProblemBrowserSession) {
  const catalog = useProblemCatalog(SIGNALING_URL);
  const query = session.problemSync.followHost
    ? session.problemSync.host.query
    : session.problemSync.localQuery;
  const text = query.text;
  const category = query.category || CATEGORY_ALL;
  const olympGrade = query.olympGrade;
  const olympLevel = query.olympLevel;
  // "Run on examples" lives in the room's shared problem, so everyone sees the
  // same verdicts whoever pressed the button.
  const sharedRun = session.problemSync.host.examples ?? null;
  const [localRunning, setLocalRunning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [stdinSeed, setStdinSeed] = useState<{
    readonly token: number;
    readonly value: string;
  } | null>(null);

  const slug = visibleProblemSlug(session.problemSync);
  const run = sharedRun && sharedRun.slug === slug ? sharedRun : null;
  const verdicts: readonly ExampleVerdict[] = run?.verdicts ?? [];
  const examplesRunning = localRunning || run?.running === true;
  const categories = useMemo(() => problemCategories(catalog.problems), [catalog.problems]);
  const grades = useMemo(() => olympiadGrades(catalog.problems), [catalog.problems]);
  const levels = useMemo(() => olympiadLevels(catalog.problems), [catalog.problems]);
  const rows = useMemo(
    () =>
      filterProblems(catalog.problems, {
        text,
        category,
        olympGrade: category === CATEGORY_OLYMPIAD ? olympGrade : null,
        olympLevel: category === CATEGORY_OLYMPIAD ? olympLevel : null,
      }),
    [catalog.problems, text, category, olympGrade, olympLevel],
  );
  const navSlugs = useMemo(() => {
    const inView = rows.map((row) => row.slug);
    if (inView.length > 1 && (slug === null || inView.includes(slug))) {
      return inView;
    }
    return catalog.problems.map((problem) => problem.slug);
  }, [rows, catalog.problems, slug]);
  const detail = slug ? (catalog.details[slug] ?? null) : null;
  const history = session.problemSync.followHost
    ? session.problemSync.host.history
    : session.problemSync.localHistory;

  useEffect(() => {
    if (!slug) {
      return;
    }
    void catalog.loadDetail(slug);
    setConfirming(false);
  }, [slug, catalog.loadDetail]);

  const publishQuery = (patch: Partial<ProblemListQuery>): void => {
    session.setProblemQuery({ ...query, ...patch });
  };

  const select = (next: string | null): void => {
    if (next) {
      session.chooseProblem(next);
    }
  };

  const applyLoad = (): void => {
    if (!detail || !session.code) {
      return;
    }
    const language = starterLanguage(session.code.language);
    session.code.setLanguage(language);
    session.code.replaceText(problemStarter(language, detail.title));
    setStdinSeed({ token: Date.now(), value: firstExampleInput(detail) });
    setConfirming(false);
  };

  /**
   * Opens the problem on collaborare.ro with the editor code in the link, so
   * the site fills its editor and submits it (it keeps its login on its own
   * domain). The code is also copied, as a fallback for languages it can't judge.
   */
  const submitOnSite = async (): Promise<SubmitOutcome> => {
    if (!detail || detail.collabOnly) {
      return 'opened';
    }
    const siteSlug = detail.siteSlug ?? detail.slug;
    const code = session.code?.text.toString() ?? '';
    const handoff = session.code ? submitHandoffUrl(siteSlug, session.code.language, code) : null;
    const copied = await copyToClipboard(code);
    void Linking.openURL(handoff ?? problemPageUrl(siteSlug));
    if (handoff) {
      return 'sent';
    }
    return copied ? 'copied' : 'opened';
  };

  const runExamples = (): void => {
    if (!detail || !session.code || detail.examples.length === 0 || examplesRunning) {
      return;
    }
    const program = editorRunProgram({
      language: session.code.language,
      source: session.code.text.toString(),
    });
    if (program.code !== session.code.text.toString()) {
      session.code.replaceText(program.code);
    }
    if (session.code.language !== program.language) {
      session.code.adoptLanguage(program.language);
    }
    const problemSlug = detail.slug;
    setLocalRunning(true);
    session.shareExamples({ slug: problemSlug, running: true, verdicts: [] });
    void runProblemExamples({
      language: program.language,
      code: program.code,
      examples: detail.examples,
      run: runOnHostedCompiler,
    })
      .then((result) =>
        session.shareExamples({ slug: problemSlug, running: false, verdicts: result }),
      )
      .catch(() => session.shareExamples({ slug: problemSlug, running: false, verdicts: [] }))
      .finally(() => setLocalRunning(false));
  };

  return {
    problems: rows,
    total: catalog.problems.length,
    loading: catalog.loading,
    error: catalog.error,
    stale: catalog.stale,
    categories,
    grades,
    levels,
    text,
    category,
    olympGrade,
    olympLevel,
    slug,
    detail,
    detailLoading: catalog.detailLoading && detail === null,
    detailError: catalog.detailError,
    followHost: session.problemSync.followHost,
    isHost: session.isHost,
    history,
    verdicts,
    examplesRunning,
    examplesBy: run && !run.running && run.verdicts.length > 0 ? (run.byName ?? null) : null,
    confirming,
    stdinSeed,
    listing: query.listing,
    setText: (value: string) => publishQuery({ text: value, listing: true }),
    setCategory: (next: string) => {
      publishQuery({
        category: next,
        listing: true,
        ...(next === CATEGORY_OLYMPIAD ? {} : { olympGrade: null, olympLevel: null }),
      });
    },
    setOlympGrade: (grade: number | null) => publishQuery({ olympGrade: grade, listing: true }),
    setOlympLevel: (level: string | null) => publishQuery({ olympLevel: level, listing: true }),
    showList: () => publishQuery({ listing: true }),
    select,
    canNavigate: navSlugs.length > 0,
    prev: () => select(stepProblem(navSlugs, slug, -1)),
    next: () => select(stepProblem(navSlugs, slug, 1)),
    random: () => select(randomProblem(navSlugs, slug, Math.random)),
    setFollowHost: session.setFollowHost,
    requestLoad: () => {
      if (!detail || !session.code) {
        return;
      }
      if (shouldConfirmOverwrite(session.code.text.toString(), detail)) {
        setConfirming(true);
        return;
      }
      applyLoad();
    },
    confirmLoad: (replace: boolean) => {
      if (replace) {
        applyLoad();
        return;
      }
      setConfirming(false);
    },
    runExamples,
    submitOnSite,
  };
}
