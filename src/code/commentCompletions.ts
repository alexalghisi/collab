import type { CodeLanguage } from './languages';
import { commentBeingTyped, type CommentProblem } from './commentSuggest';

/** Pause after the last keystroke before asking, so typing a word asks once. */
export const COMMENT_SUGGEST_DELAY_MS = 450;

export interface CommentContext {
  readonly language: CodeLanguage;
  readonly problem: CommentProblem | null;
}

interface Position {
  readonly lineNumber: number;
  readonly column: number;
}

interface TextModel {
  getLineContent(line: number): string;
  getValue(): string;
  getOffsetAt(position: Position): number;
}

interface CancellationToken {
  readonly isCancellationRequested: boolean;
  onCancellationRequested(listener: () => void): { dispose(): void };
}

export interface InlineItem {
  readonly insertText: string;
  readonly range: {
    startLineNumber: number;
    startColumn: number;
    endLineNumber: number;
    endColumn: number;
  };
}

export interface CommentProviderOptions {
  readonly context: () => CommentContext;
  readonly baseUrl: string;
  readonly fetchImpl?: typeof fetch;
  readonly delayMs?: number;
}

/** The suggestion as inserted at the cursor: a space first if the student stopped after a word. */
export function insertAfterTyped(lineBeforeCursor: string, suggestion: string): string {
  const needsSpace = /\S$/.test(lineBeforeCursor) && !/(\/\/|\/\*|#)$/.test(lineBeforeCursor);
  return `${needsSpace ? ' ' : ''}${suggestion}`;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Monaco inline-completion provider: while the cursor is in a comment, asks the
 * server to finish it from the problem statement and the code, as ghost text
 * the student accepts with Tab.
 */
export function createCommentProvider({
  context,
  baseUrl,
  fetchImpl = fetch,
  delayMs = COMMENT_SUGGEST_DELAY_MS,
}: CommentProviderOptions) {
  const cache = new Map<string, string>();
  const none = { items: [] as InlineItem[] };

  return {
    async provideInlineCompletions(
      model: TextModel,
      position: Position,
      _context: unknown,
      token: CancellationToken,
    ): Promise<{ items: InlineItem[] }> {
      const { language, problem } = context();
      const line = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
      if (token.isCancellationRequested || !commentBeingTyped(line, language)) {
        return none;
      }
      const text = model.getValue();
      const offset = model.getOffsetAt(position);
      const before = text.slice(0, offset);
      const after = text.slice(offset);
      const key = `${language}|${problem?.title ?? ''}|${before}`;
      let suggestion = cache.get(key);
      if (suggestion === undefined) {
        await wait(delayMs);
        if (token.isCancellationRequested) {
          return none;
        }
        const abort = new AbortController();
        const listener = token.onCancellationRequested(() => abort.abort());
        try {
          const response = await fetchImpl(`${baseUrl}/code/comment`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ language, problem, before, after }),
            signal: abort.signal,
          });
          if (!response.ok) {
            return none;
          }
          const body = (await response.json()) as { suggestion?: unknown };
          suggestion = typeof body.suggestion === 'string' ? body.suggestion : '';
        } catch {
          return none;
        } finally {
          listener.dispose();
        }
        if (cache.size > 50) {
          cache.clear();
        }
        cache.set(key, suggestion);
      }
      if (!suggestion) {
        return none;
      }
      const range = {
        startLineNumber: position.lineNumber,
        startColumn: position.column,
        endLineNumber: position.lineNumber,
        endColumn: position.column,
      };
      return { items: [{ insertText: insertAfterTyped(line, suggestion), range }] };
    },
    disposeInlineCompletions(): void {},
    freeInlineCompletions(): void {},
  };
}

/** Monaco's language ids for the editor's languages. */
export const MONACO_COMMENT_LANGUAGES = [
  'cpp',
  'python',
  'javascript',
  'typescript',
  'go',
] as const;
