import { COLLAB_ONLY_NOTE, SUBMIT_NOTES, type SubmitOutcome } from '../../collaborare/handoff';
import { useEffect, useState } from 'react';
import {
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ExampleVerdict } from '../../collaborare/examples';
import { CATEGORY_OLYMPIAD, formatMemoryLimit, formatTimeLimit } from '../../collaborare/filter';
import { exampleBars } from '../../collaborare/exampleView';
import {
  parseStatement,
  withoutLeadingHeading,
  type StatementBlock,
  type StatementSpan,
} from '../../collaborare/markdown';
import {
  COLLABORARE_SITE,
  problemPageUrl,
  type ProblemCategory,
  type ProblemDetail,
  type ProblemSummary,
} from '../../collaborare/types';
import { colors } from '../../theme';
import { SiteMarkdown } from './SiteMarkdown';

const webSampleText =
  Platform.OS === 'web'
    ? ({ whiteSpace: 'pre-wrap' } as unknown as NonNullable<Text['props']['style']>)
    : null;

/** collaborare.ro's statement palette, so the panel reads like the problem page. */
const SITE = {
  primary: '#f3ba25',
  text: '#eeebe4',
  muted: '#8f9aa4',
  card: '#13191f',
  code: '#05080b',
  border: '#282f36',
} as const;

const ACCENT = SITE.primary;

const SANS = Platform.select({
  web: '"Space Grotesk", ui-sans-serif, system-ui, sans-serif',
  default: undefined,
});
const MONO = Platform.select({
  web: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  default: 'monospace',
});

const SUBMIT_HINT =
  'Opens this problem on collaborare.ro with your code already in its editor and submits it there.';

export interface ProblemsPanelProps {
  problems: readonly ProblemSummary[];
  loading: boolean;
  error: string | null;
  stale: boolean;
  categories: readonly ProblemCategory[];
  grades: readonly number[];
  levels: readonly string[];
  text: string;
  category: string;
  olympGrade: number | null;
  olympLevel: string | null;
  slug: string | null;
  detail: ProblemDetail | null;
  detailLoading: boolean;
  detailError: string | null;
  followHost: boolean;
  isHost: boolean;
  history: readonly string[];
  verdicts: readonly ExampleVerdict[];
  examplesRunning: boolean;
  /** Who ran the shared example verdicts on screen, when known. */
  examplesBy?: string | null;
  confirming: boolean;
  listing: boolean;
  onShowList: () => void;
  onText: (text: string) => void;
  onCategory: (key: string) => void;
  onOlympGrade: (grade: number | null) => void;
  onOlympLevel: (level: string | null) => void;
  onSelect: (slug: string) => void;
  canNavigate?: boolean;
  onPrev: () => void;
  onNext: () => void;
  onRandom: () => void;
  onLoad: () => void;
  onConfirmLoad: (replace: boolean) => void;
  onRunExamples: () => void;
  /** Sends the editor code to the problem on collaborare.ro and submits it there. */
  onSubmit: () => Promise<SubmitOutcome>;
  onClose: () => void;
}

export function ProblemsPanel(props: ProblemsPanelProps) {
  const {
    problems,
    loading,
    error,
    stale,
    categories,
    grades,
    levels,
    text,
    category,
    olympGrade,
    olympLevel,
    slug,
    detail,
    detailLoading,
    detailError,
    followHost,
    isHost,
    history,
    verdicts,
    examplesRunning,
    examplesBy,
    confirming,
    listing,
    onShowList,
    onText,
    onCategory,
    onOlympGrade,
    onOlympLevel,
    onSelect,
    canNavigate = problems.length > 0,
    onPrev,
    onNext,
    onRandom,
    onLoad,
    onConfirmLoad,
    onRunExamples,
    onSubmit,
    onClose,
  } = props;
  const [submitNote, setSubmitNote] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const onKey = (event: KeyboardEvent): void => {
      if (!event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        onNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onNext, onPrev]);

  const page = slug ? problemPageUrl(detail?.siteSlug ?? slug) : COLLABORARE_SITE;
  const collabOnly = detail?.collabOnly === true;
  const titleFor = (item: string): string =>
    problems.find((problem) => problem.slug === item)?.title ??
    (detail?.slug === item ? detail.title : item);

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <Text style={styles.heading} accessibilityRole="header">
          Problems
        </Text>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Hide problems"
          style={styles.headerButton}
        >
          <Text style={styles.headerButtonText}>Hide</Text>
        </Pressable>
      </View>
      <View style={styles.followRow}>
        <View
          accessibilityLabel="Synced with everyone in the room"
          style={[styles.chip, followHost && styles.chipActive]}
        >
          <Text style={styles.chipText}>
            {isHost ? 'Synced · you are the host' : 'Synced with the room'}
          </Text>
        </View>
      </View>
      {listing && (
        <>
          <TextInput
            value={text}
            onChangeText={onText}
            placeholder="Search problems"
            placeholderTextColor={colors.textSubtle}
            style={styles.search}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search problems"
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            style={styles.chipScroll}
          >
            {categories.map((item) => (
              <Pressable
                key={item.key}
                onPress={() => onCategory(item.key)}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: category === item.key }}
                style={[styles.chip, category === item.key && styles.chipActive]}
              >
                <Text style={styles.chipText}>{item.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {category === CATEGORY_OLYMPIAD && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              <Chip
                label="Toate clasele"
                active={olympGrade === null}
                onPress={() => onOlympGrade(null)}
              />
              {grades.map((grade) => (
                <Chip
                  key={grade}
                  label={`Grade ${grade}`}
                  active={olympGrade === grade}
                  onPress={() => onOlympGrade(grade)}
                />
              ))}
              <Chip
                label="Any stage"
                active={olympLevel === null}
                onPress={() => onOlympLevel(null)}
              />
              {levels.map((level) => (
                <Chip
                  key={level}
                  label={level.toUpperCase()}
                  active={olympLevel === level}
                  onPress={() => onOlympLevel(level)}
                />
              ))}
            </ScrollView>
          )}
        </>
      )}
      {error && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{error}</Text>
          <Pressable
            onPress={() => void Linking.openURL(page)}
            accessibilityRole="link"
            accessibilityLabel="Open collaborare.ro"
          >
            <Text style={styles.link}>Open collaborare.ro</Text>
          </Pressable>
        </View>
      )}
      {stale && !error && (
        <Text style={styles.note}>Showing the saved list. The catalog could not be refreshed.</Text>
      )}
      <View style={styles.nav}>
        <NavButton
          label="◀ Prev"
          a11yLabel="Previous problem"
          hint="Alt+Left"
          onPress={onPrev}
          disabled={!canNavigate}
        />
        <NavButton
          label="Next ▶"
          a11yLabel="Next problem"
          hint="Alt+Right"
          onPress={onNext}
          disabled={!canNavigate}
        />
        <NavButton
          label="Random"
          hint="Pick another problem"
          onPress={onRandom}
          disabled={!canNavigate}
        />
      </View>
      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        {loading && <Text style={styles.note}>Loading problems…</Text>}
        {!loading && problems.length === 0 && !error && (
          <Text style={styles.note}>No problems match this search.</Text>
        )}
        {listing &&
          problems.map((problem) => (
            <ProblemRow
              key={problem.slug}
              problem={problem}
              selected={problem.slug === slug}
              onPress={() => onSelect(problem.slug)}
            />
          ))}
        {detailLoading && <Text style={styles.note}>Loading the statement…</Text>}
        {detailError && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{detailError}</Text>
            <Pressable
              onPress={() => void Linking.openURL(page)}
              accessibilityRole="link"
              accessibilityLabel="Open this problem on collaborare.ro"
            >
              <Text style={styles.link}>Open on collaborare.ro</Text>
            </Pressable>
          </View>
        )}
        {!listing && detail && (
          <View>
            {kickerLine(detail) !== '' && <Text style={styles.kicker}>{kickerLine(detail)}</Text>}
            <Text style={styles.title} accessibilityRole="header" aria-level={2}>
              {detail.title}
            </Text>
            <View style={styles.limitChips}>
              {limitChips(detail).map((chip) => (
                <Text key={chip} style={styles.limitChip}>
                  {chip}
                </Text>
              ))}
            </View>
            <View style={styles.statementBody}>
              <Prose source={detail.statement} imageAlt={`Figură din problema ${detail.title}`} />
            </View>
            {!SiteMarkdown &&
              detail.images.map((image) => (
                <Image
                  key={image.url}
                  source={{ uri: image.url }}
                  accessibilityLabel={image.alt === '' ? 'Problem figure' : image.alt}
                  style={styles.figure}
                  resizeMode="contain"
                />
              ))}
            <Text
              style={[styles.sectionTitle, styles.firstSection]}
              accessibilityRole="header"
              aria-level={3}
            >
              Date de intrare
            </Text>
            <Prose source={detail.inputFormat} />
            <Text style={styles.sectionTitle} accessibilityRole="header" aria-level={3}>
              Date de ieșire
            </Text>
            <Prose source={detail.outputFormat} />
            <Text style={styles.sectionTitle} accessibilityRole="header" aria-level={3}>
              Restricții
            </Text>
            <Prose source={detail.constraints} />
            {verdicts.length > 0 && (
              <Text
                style={verdicts.every((item) => item.passed) ? styles.pass : styles.fail}
                accessibilityRole="summary"
                accessibilityLiveRegion="polite"
              >
                {verdicts.filter((item) => item.passed).length}/{verdicts.length} examples passed
                {examplesBy ? ` · run by ${examplesBy}` : ''}
              </Text>
            )}
            {detail.examples.map((example, index) => (
              <View key={`${example.input}-${index}`} style={styles.example}>
                <Text style={styles.exampleTitle}>Exemplul {index + 1}</Text>
                <View style={styles.sampleRow}>
                  <SampleData label="Date de intrare (tastatură)" value={example.input} />
                  <SampleData label="Date de ieșire (ecran)" value={example.output} />
                </View>
                <Drawing input={example.input} />
                {verdicts[index] && (
                  <View accessibilityLabel={`Example ${index + 1} verdict`}>
                    <Text style={verdicts[index].passed ? styles.pass : styles.fail}>
                      {verdicts[index].passed ? '✓ Passed' : '✗ Failed'}
                      {verdicts[index].error ? ` — ${verdicts[index].error}` : ''}
                    </Text>
                    {!verdicts[index].passed && !verdicts[index].error && (
                      <SampleData label="Your output" value={verdicts[index].actual} />
                    )}
                  </View>
                )}
              </View>
            ))}
            {history.length > 1 && (
              <View style={styles.history}>
                <Text style={styles.exampleTitle}>Opened in this session</Text>
                {history.map((item) => (
                  <Pressable
                    key={item}
                    onPress={() => onSelect(item)}
                    accessibilityRole="button"
                    accessibilityLabel={titleFor(item)}
                  >
                    <Text style={styles.link}>{titleFor(item)}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>
      {confirming && (
        <View style={styles.confirm} accessibilityRole="alert">
          <Text style={styles.bannerText}>Replace the code in the editor with this starter?</Text>
          <View style={styles.nav}>
            <NavButton
              label="Replace"
              hint="Overwrite the editor"
              onPress={() => onConfirmLoad(true)}
            />
            <NavButton
              label="Keep"
              hint="Leave the editor as it is"
              onPress={() => onConfirmLoad(false)}
            />
          </View>
        </View>
      )}
      <View style={styles.actions}>
        <NavButton
          label="Back to list"
          hint="Show the problem list"
          onPress={onShowList}
          disabled={listing}
        />
        <NavButton
          label="Load into editor"
          hint="Insert a C++ or Python starter and the example input"
          onPress={onLoad}
          disabled={!detail}
        />
        <NavButton
          label={examplesRunning ? 'Running examples…' : 'Run on examples'}
          hint="Run the editor against each example"
          onPress={onRunExamples}
          disabled={!detail || detail.examples.length === 0 || examplesRunning}
        />
        {!collabOnly && (
          <Pressable
            onPress={() => void Linking.openURL(page)}
            accessibilityRole="link"
            accessibilityLabel="Open on collaborare.ro"
            style={styles.action}
          >
            <Text style={styles.actionText}>Open on collaborare.ro</Text>
          </Pressable>
        )}
        {!collabOnly && (
          <Pressable
            disabled={!detail}
            onPress={() => {
              void onSubmit().then((outcome) => setSubmitNote(SUBMIT_NOTES[outcome]));
            }}
            accessibilityRole="button"
            accessibilityLabel="Submit on collaborare.ro"
            accessibilityHint={SUBMIT_HINT}
            accessibilityState={{ disabled: !detail }}
            style={[styles.action, !detail && styles.actionDisabled]}
          >
            <Text style={styles.actionText}>Submit on collaborare.ro</Text>
          </Pressable>
        )}
        {collabOnly && <Text style={styles.note}>{COLLAB_ONLY_NOTE}</Text>}
        {!collabOnly && submitNote && <Text style={styles.note}>{submitNote}</Text>}
      </View>
    </View>
  );
}

function exampleDataText(value: string): string {
  const shown = value.endsWith('\n') ? value.slice(0, -1) : value;
  return shown === '' ? '(empty)' : shown;
}

function SampleData({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.sample}>
      <Text style={styles.sampleLabel}>{label}</Text>
      <View style={styles.sampleBox}>
        <Text style={[styles.sampleCode, webSampleText]} selectable>
          {exampleDataText(value)}
        </Text>
      </View>
    </View>
  );
}

function Spans({ spans }: { spans: readonly StatementSpan[] }) {
  return (
    <>
      {spans.map((span, index) => (
        <Text
          key={index}
          style={
            span.kind === 'code'
              ? styles.inlineCode
              : span.kind === 'bold'
                ? styles.bold
                : span.kind === 'italic'
                  ? styles.italic
                  : undefined
          }
        >
          {span.text}
        </Text>
      ))}
    </>
  );
}

/** A statement section as collaborare.ro shows it: the site's renderer on web, Text on native. */
function Prose({ source, imageAlt }: { source: string; imageAlt?: string }) {
  if (SiteMarkdown) {
    return <SiteMarkdown text={source} imageAlt={imageAlt} />;
  }
  return <Statement source={source} />;
}

/** A statement in collaborare.ro's Markdown subset: headings, paragraphs, bullets, code. */
function Statement({ source, omitHeading }: { source: string; omitHeading?: string }) {
  const blocks = parseStatement(source);
  return (
    <Blocks
      blocks={omitHeading === undefined ? blocks : withoutLeadingHeading(blocks, omitHeading)}
    />
  );
}

function Blocks({ blocks, tight }: { blocks: readonly StatementBlock[]; tight?: boolean }) {
  return (
    <View>
      {blocks.map((block, index) => {
        if (block.kind === 'code') {
          return (
            <View key={index} style={[styles.sampleBox, tight && styles.explanationCode]}>
              <Text style={[styles.sampleCode, webSampleText]} selectable>
                {block.text.replace(/\n$/, '')}
              </Text>
            </View>
          );
        }
        if (block.kind === 'heading') {
          return (
            <Text
              key={index}
              style={styles.statementHeading}
              accessibilityRole="header"
              aria-level={Math.min(6, block.level + 1)}
            >
              <Spans spans={block.spans} />
            </Text>
          );
        }
        if (block.kind === 'bullet' && !tight) {
          return (
            <View key={index} style={styles.bulletRow}>
              <Text style={styles.bulletMark}>•</Text>
              <Text style={styles.bulletText}>
                <Spans spans={block.spans} />
              </Text>
            </View>
          );
        }
        return (
          <Text key={index} style={tight ? styles.explanationLine : styles.statement}>
            {block.kind === 'bullet' ? '•  ' : null}
            <Spans spans={block.spans} />
          </Text>
        );
      })}
    </View>
  );
}

const DRAWING_HEIGHT = 64;

/** The "Desen" bar drawing collaborare.ro shows for an array example. */
function Drawing({ input }: { input: string }) {
  const bars = exampleBars(input);
  if (bars.length === 0) {
    return null;
  }
  const largest = Math.max(1, ...bars.map((bar) => Math.abs(bar.value)));
  return (
    <View style={styles.drawing} accessibilityLabel="Example drawing">
      <Text style={styles.drawingTitle}>Desen</Text>
      <View style={styles.drawingBars}>
        {bars.map((bar) => (
          <View key={bar.position} style={styles.drawingColumn}>
            <Text style={styles.drawingValue}>{bar.value}</Text>
            <View
              style={[
                styles.drawingBar,
                { height: Math.max(4, (Math.abs(bar.value) / largest) * DRAWING_HEIGHT) },
              ]}
            />
            <Text style={styles.drawingIndex}>{bar.position}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The yellow line above the title on collaborare.ro: source, then the grade. */
function kickerLine(problem: ProblemSummary): string {
  const grade = problem.olympGrade === null ? null : `clasa a ${problem.olympGrade}-a`;
  return [problem.source, grade].filter(Boolean).join(' · ');
}

/** The bordered limit chips under the title on collaborare.ro. */
function limitChips(problem: ProblemSummary): string[] {
  const time = formatTimeLimit(problem.timeLimitMs);
  const memory = formatMemoryLimit(problem.memoryLimitKb);
  return [
    time === null ? null : `timp ${time.replace(' ', '')}`,
    memory === null ? null : `memorie ${memory}`,
    problem.testsCount === null ? null : `${problem.testsCount} teste`,
  ].filter((chip): chip is string => chip !== null);
}

function limitLine(problem: ProblemSummary): string {
  const time = formatTimeLimit(problem.timeLimitMs);
  const memory = formatMemoryLimit(problem.memoryLimitKb);
  const tests = problem.testsCount === null ? null : `${problem.testsCount} tests`;
  // Non-breaking spaces keep "256 MB" and "2 s" on one line in a narrow column.
  return [problem.topic, problem.source, time, memory, tests]
    .filter(Boolean)
    .map((part) => String(part).replace(/ (?=\S+$)/, '\u00a0'))
    .join(' · ');
}

function ProblemRow({
  problem,
  selected,
  onPress,
}: {
  problem: ProblemSummary;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={problem.title}
      accessibilityState={{ selected }}
      style={[styles.row, selected && styles.rowSelected]}
    >
      <Text style={styles.rowTitle}>{problem.title}</Text>
      <Text style={styles.meta}>{limitLine(problem)}</Text>
    </Pressable>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

function NavButton({
  label,
  a11yLabel,
  hint,
  onPress,
  disabled = false,
}: {
  label: string;
  a11yLabel?: string;
  hint: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      style={[styles.action, disabled && styles.actionDisabled]}
    >
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    height: '100%',
    minWidth: 0,
    minHeight: 0,
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  heading: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  headerButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  headerButtonText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  followRow: {
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  search: {
    marginHorizontal: 12,
    marginTop: 8,
    borderRadius: 10,
    backgroundColor: colors.surfaceRaised,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
  },
  chipScroll: {
    flexGrow: 0,
    marginTop: 8,
  },
  chips: {
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  chip: {
    borderRadius: 999,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipActive: {
    backgroundColor: colors.primary,
  },
  chipText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  banner: {
    marginHorizontal: 12,
    marginTop: 8,
    gap: 4,
  },
  bannerText: {
    color: colors.text,
    fontSize: 13,
  },
  note: {
    color: colors.textMuted,
    fontSize: 12,
    marginHorizontal: 12,
    marginTop: 6,
  },
  nav: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  body: {
    flex: 1,
    minHeight: 0,
  },
  bodyContent: {
    padding: 12,
    gap: 8,
  },
  row: {
    borderRadius: 10,
    backgroundColor: colors.surfaceRaised,
    padding: 10,
    gap: 4,
  },
  rowSelected: {
    borderWidth: 1,
    borderColor: colors.primary,
  },
  rowTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  title: {
    color: SITE.text,
    fontFamily: SANS,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    marginTop: 6,
  },
  kicker: {
    color: SITE.primary,
    fontFamily: MONO,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  limitChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  limitChip: {
    color: SITE.muted,
    fontFamily: MONO,
    fontSize: 12,
    lineHeight: 16,
    borderWidth: 1,
    borderColor: SITE.border,
    borderRadius: 4,
    backgroundColor: SITE.card,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  statementBody: {
    marginTop: 6,
  },
  bulletRow: {
    flexDirection: 'row',
    gap: 8,
    paddingLeft: 4,
    marginVertical: 2,
  },
  bulletMark: {
    color: SITE.muted,
    fontFamily: SANS,
    fontSize: 15,
    lineHeight: 24,
  },
  bulletText: {
    flex: 1,
    color: SITE.text,
    fontFamily: SANS,
    fontSize: 15,
    lineHeight: 24,
  },
  meta: {
    color: colors.textMuted,
    fontSize: 12,
  },
  statement: {
    color: SITE.text,
    fontFamily: SANS,
    fontSize: 15,
    lineHeight: 25,
    marginVertical: 5,
  },
  figure: {
    width: '100%',
    height: 180,
    marginTop: 8,
    backgroundColor: colors.surfaceRaised,
  },
  sectionTitle: {
    color: SITE.primary,
    fontFamily: MONO,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 16,
  },
  firstSection: {
    marginTop: 24,
  },
  statementHeading: {
    color: SITE.text,
    fontFamily: SANS,
    fontSize: 15,
    lineHeight: 24,
    marginTop: 4,
  },
  inlineCode: {
    fontFamily: MONO,
    fontSize: 13,
    color: SITE.primary,
    backgroundColor: SITE.code,
  },
  bold: {
    fontWeight: '600',
    color: SITE.primary,
  },
  italic: {
    fontStyle: 'italic',
  },
  example: {
    marginTop: 22,
    gap: 8,
  },
  exampleTitle: {
    color: SITE.primary,
    fontFamily: MONO,
    fontSize: 12,
  },
  sampleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  sample: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 160,
    minWidth: 140,
    gap: 4,
  },
  sampleLabel: {
    color: SITE.muted,
    fontFamily: MONO,
    fontSize: 12,
  },
  explanationLine: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 19,
  },
  explanationCode: {
    marginTop: 6,
  },
  drawing: {
    borderWidth: 1,
    borderColor: SITE.border,
    borderRadius: 4,
    backgroundColor: SITE.card,
    padding: 12,
    gap: 4,
  },
  drawingTitle: {
    color: SITE.muted,
    fontFamily: MONO,
    fontSize: 12,
  },
  drawingBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 4,
  },
  drawingColumn: {
    alignItems: 'center',
    gap: 2,
  },
  drawingValue: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '700',
  },
  drawingBar: {
    width: 18,
    borderRadius: 2,
    backgroundColor: ACCENT,
  },
  drawingIndex: {
    color: colors.textMuted,
    fontSize: 9,
  },
  sampleBox: {
    borderWidth: 1,
    borderColor: SITE.border,
    borderRadius: 4,
    backgroundColor: SITE.code,
  },
  sampleCode: {
    color: SITE.text,
    fontFamily: MONO,
    fontSize: 14,
    lineHeight: 20,
    padding: 12,
  },
  pass: {
    color: colors.success,
    fontSize: 13,
    fontWeight: '700',
  },
  fail: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: '700',
  },
  history: {
    marginTop: 12,
    gap: 4,
  },
  link: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  confirm: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 6,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  action: {
    borderRadius: 8,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: 10,
    paddingVertical: 8,
    maxWidth: '100%',
  },
  actionDisabled: {
    opacity: 0.55,
  },
  actionText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
});
