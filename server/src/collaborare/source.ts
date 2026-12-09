import {
  detailFromRow,
  isProblemSlug,
  summaryFromRow,
  type CatalogRow,
} from '../../../src/collaborare/map';
import {
  PUBLIC_CATALOG_KEY,
  PUBLIC_CATALOG_SCHEMA,
  PUBLIC_CATALOG_URL,
  publicCatalogHeaders,
} from '../../../src/collaborare/publicCatalog';
import type { ProblemDetail, ProblemSummary } from '../../../src/collaborare/types';

/** Public catalog the collaborare.ro site itself reads. Not a service-role key. */
export const DEFAULT_CATALOG_URL = PUBLIC_CATALOG_URL;
export const DEFAULT_CATALOG_KEY = PUBLIC_CATALOG_KEY;

const LIST_COLUMNS =
  'slug,title,source,topic,category,time_limit_ms,memory_limit_kb,tests_count,difficulty,olymp_grade,olymp_level';
const DETAIL_COLUMNS = `${LIST_COLUMNS},statement,input_format,output_format,constraints,hint,examples`;

export const CATALOG_TTL_MS = 5 * 60 * 1000;
export const CATALOG_PAGE_SIZE = 1000;
export const CATALOG_MAX_PAGES = 20;

export interface ProblemCatalog {
  list(): Promise<{ fetchedAt: string; problems: ProblemSummary[] }>;
  detail(slug: string): Promise<ProblemDetail | null>;
}

interface SourceOptions {
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
  readonly ttlMs?: number;
  readonly url?: string;
  readonly key?: string;
  readonly schema?: string;
  /** Rows kept in this repo and served after the public catalog's own. */
  readonly localRows?: readonly CatalogRow[];
}

function catalogBase(): string {
  return (process.env.COLLABORARE_SUPABASE_URL ?? DEFAULT_CATALOG_URL).replace(/\/$/, '');
}

function catalogKey(): string {
  return process.env.COLLABORARE_SUPABASE_KEY ?? DEFAULT_CATALOG_KEY;
}

function catalogSchema(): string {
  return process.env.COLLABORARE_SUPABASE_SCHEMA ?? PUBLIC_CATALOG_SCHEMA;
}

async function readRows(response: Response): Promise<CatalogRow[]> {
  if (!response.ok) {
    throw new Error(`catalog answered ${response.status}`);
  }
  const body: unknown = await response.json();
  if (!Array.isArray(body)) {
    throw new Error('catalog was not a list');
  }
  return body as CatalogRow[];
}

export function createProblemCatalog(options: SourceOptions = {}): ProblemCatalog {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? CATALOG_TTL_MS;
  const base = (options.url ?? catalogBase()).replace(/\/$/, '');
  const key = options.key ?? catalogKey();
  const schema = options.schema ?? catalogSchema();
  const localRows = options.localRows ?? [];
  let listCache: {
    readonly at: number;
    readonly fetchedAt: string;
    readonly problems: ProblemSummary[];
    readonly remoteSlugs: ReadonlySet<string>;
  } | null = null;
  const details = new Map<
    string,
    { readonly at: number; readonly problem: ProblemDetail | null }
  >();

  const headers = publicCatalogHeaders(key, schema);

  const loadList = async (): Promise<{ fetchedAt: string; problems: ProblemSummary[] }> => {
    const cached = listCache;
    if (cached && now() - cached.at < ttlMs) {
      return { fetchedAt: cached.fetchedAt, problems: cached.problems };
    }
    const rows: CatalogRow[] = [];
    for (let page = 0; page < CATALOG_MAX_PAGES; page += 1) {
      const endpoint = new URL('/rest/v1/problems', base);
      endpoint.searchParams.set('select', LIST_COLUMNS);
      endpoint.searchParams.set('order', 'difficulty.asc,title.asc,slug.asc');
      endpoint.searchParams.set('limit', String(CATALOG_PAGE_SIZE));
      endpoint.searchParams.set('offset', String(page * CATALOG_PAGE_SIZE));
      const batch = await readRows(await fetchImpl(endpoint, { headers }));
      rows.push(...batch);
      if (batch.length < CATALOG_PAGE_SIZE) {
        break;
      }
    }
    const remoteSlugs = new Set(
      rows.flatMap((row) => (typeof row.slug === 'string' && row.slug !== '' ? [row.slug] : [])),
    );
    const local = localRows.filter((row) => !remoteSlugs.has(String(row.slug ?? '')));
    const problems = [...rows, ...local].flatMap((row) => {
      const summary = summaryFromRow(row);
      return summary ? [summary] : [];
    });
    const fetchedAt = new Date(now()).toISOString();
    listCache = { at: now(), fetchedAt, problems, remoteSlugs };
    return { fetchedAt, problems };
  };

  return {
    list: loadList,
    async detail(slug) {
      if (!isProblemSlug(slug)) {
        return null;
      }
      const local = localRows.find((row) => row.slug === slug);
      const cached = details.get(slug);
      if (cached && now() - cached.at < ttlMs) {
        return cached.problem;
      }
      // The public catalog wins when the same slug exists in both places.
      // A fresh list already knows which slugs are remote, so a local-only
      // problem does not need another request.
      const listed = listCache;
      if (local && listed && now() - listed.at < ttlMs && !listed.remoteSlugs.has(slug)) {
        const problem = detailFromRow(local);
        details.set(slug, { at: now(), problem });
        return problem;
      }
      const endpoint = new URL('/rest/v1/problems', base);
      endpoint.searchParams.set('select', DETAIL_COLUMNS);
      endpoint.searchParams.set('slug', `eq.${slug}`);
      endpoint.searchParams.set('limit', '1');
      const rows = await readRows(await fetchImpl(endpoint, { headers }));
      const remote = rows[0] ? detailFromRow(rows[0]) : null;
      const problem = remote ?? (local ? detailFromRow(local) : null);
      details.set(slug, { at: now(), problem });
      return problem;
    },
  };
}
