import { describe, expect, it, vi } from 'vitest';
import { fetchProblemList, memoryProblemCache, PROBLEM_LIST_CACHE_KEY } from './client';

const summary = (slug: string) => ({
  slug,
  title: slug,
  source: 'Simulare OJI clasa a VIII-a',
  topic: 'Șiruri de caractere',
  category: 'oji',
  timeLimitMs: 1000,
  memoryLimitKb: 262144,
  testsCount: 20,
  difficulty: 2,
  olympGrade: 8,
  olympLevel: 'oji',
  url: `https://collaborare.ro/probleme/${slug}`,
});

describe('problem list freshness', () => {
  it('shows a problem added on collaborare.ro a few minutes later, without a new cache key', async () => {
    const cache = memoryProblemCache();
    const start = Date.UTC(2026, 11, 12, 9, 30);
    const first = vi.fn(async () =>
      Response.json({ fetchedAt: new Date(start).toISOString(), problems: [summary('sim8-prim')] }),
    );
    await fetchProblemList({ signalingUrl: 'https://s', fetchImpl: first, cache, now: start });
    expect(cache.read(PROBLEM_LIST_CACHE_KEY)).toContain('sim8-prim');

    const later = start + 3 * 60 * 1000;
    const second = vi.fn(async () =>
      Response.json({
        fetchedAt: new Date(later).toISOString(),
        problems: [summary('sim8-prim'), summary('sim8-cuvinte')],
      }),
    );
    const list = await fetchProblemList({
      signalingUrl: 'https://s',
      fetchImpl: second,
      cache,
      now: later,
    });
    expect(second).toHaveBeenCalledTimes(1);
    expect(list.problems.map((p) => p.slug)).toContain('sim8-cuvinte');
  });
});
