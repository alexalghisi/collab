import { describe, expect, it, vi } from 'vitest';
import { createCommentProvider, insertAfterTyped } from './commentCompletions';

function model(text: string) {
  const lines = text.split('\n');
  return {
    getLineContent: (line: number) => lines[line - 1] ?? '',
    getValue: () => text,
    getOffsetAt: ({ lineNumber, column }: { lineNumber: number; column: number }) =>
      lines.slice(0, lineNumber - 1).reduce((sum, l) => sum + l.length + 1, 0) + column - 1,
  };
}

const token = (cancelled = false) => ({
  isCancellationRequested: cancelled,
  onCancellationRequested: () => ({ dispose: () => undefined }),
});

const problem = {
  title: 'Pereche de valoare maximă',
  statement: 'Numim pereche două celule consecutive.',
  inputFormat: 'n',
  outputFormat: 'max',
};

describe('inserting a suggestion', () => {
  it('adds a space when the student stopped mid-word boundary', () => {
    expect(insertAfterTyped('// citim', 'n si vectorul')).toBe(' n si vectorul');
    expect(insertAfterTyped('// citim ', 'n si vectorul')).toBe('n si vectorul');
    expect(insertAfterTyped('// ', 'citim n')).toBe('citim n');
  });

  it('puts a space between the marker and the words when nothing follows it yet', () => {
    expect(insertAfterTyped('int x;  //', 'minimul curent')).toBe(' minimul curent');
    expect(insertAfterTyped('#', 'citim n')).toBe(' citim n');
  });
});

describe('the comment completion provider', () => {
  it('asks the server with the problem and shows its answer as ghost text', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ suggestion: 'n si cele n numere' })),
    );
    const provider = createCommentProvider({
      context: () => ({ language: 'cpp', problem }),
      fetchImpl,
      baseUrl: 'http://server',
      delayMs: 0,
    });
    const code = 'int main() {\n  // citim \n}';
    const result = await provider.provideInlineCompletions(
      model(code),
      { lineNumber: 2, column: 12 },
      {},
      token(),
    );
    expect(result.items).toEqual([
      {
        insertText: 'n si cele n numere',
        range: { startLineNumber: 2, startColumn: 12, endLineNumber: 2, endColumn: 12 },
      },
    ]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://server/code/comment');
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ language: 'cpp', problem, before: 'int main() {\n  // citim ' });
  });

  it('stays quiet in code and when the request was cancelled', async () => {
    const fetchImpl = vi.fn();
    const provider = createCommentProvider({
      context: () => ({ language: 'cpp', problem: null }),
      fetchImpl,
      baseUrl: 'http://server',
      delayMs: 0,
    });
    const inCode = await provider.provideInlineCompletions(
      model('cin >> n'),
      { lineNumber: 1, column: 9 },
      {},
      token(),
    );
    const cancelled = await provider.provideInlineCompletions(
      model('// a'),
      { lineNumber: 1, column: 5 },
      {},
      token(true),
    );
    expect(inCode.items).toEqual([]);
    expect(cancelled.items).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('shows nothing when the server fails', async () => {
    const provider = createCommentProvider({
      context: () => ({ language: 'python', problem: null }),
      fetchImpl: async () => new Response('{}', { status: 503 }),
      baseUrl: 'http://server',
      delayMs: 0,
    });
    const result = await provider.provideInlineCompletions(
      model('# citim'),
      { lineNumber: 1, column: 8 },
      {},
      token(),
    );
    expect(result.items).toEqual([]);
  });
});
