import type { CodeLanguage } from './languages';

/** Longest suggestion shown as ghost text: one comment line, not a paragraph. */
export const MAX_COMMENT_SUGGESTION = 120;
/** Code sent around the cursor, so the request stays small. */
export const MAX_CONTEXT_CHARS = 2000;
/** Statement text sent with the request. */
export const MAX_STATEMENT_CHARS = 2500;

export interface CommentProblem {
  readonly title: string;
  readonly statement: string;
  readonly inputFormat: string;
  readonly outputFormat: string;
}

export interface CommentRequest {
  readonly language: CodeLanguage;
  readonly problem: CommentProblem | null;
  /** Code from the start of the file up to the cursor. */
  readonly before: string;
  /** Code after the cursor. */
  readonly after: string;
  /** Words of the comment typed so far. */
  readonly typed: string;
}

export interface CommentInProgress {
  readonly marker: '//' | '/*' | '#';
  readonly typed: string;
}

function markersFor(language: CodeLanguage): readonly ('//' | '/*' | '#')[] {
  return language === 'python' ? ['#'] : ['//', '/*'];
}

/** Index where a comment starts on this line, skipping markers inside string literals. */
function commentStart(line: string, marker: string): number {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (line.startsWith(marker, i)) {
      return i;
    }
  }
  return -1;
}

/**
 * The comment the cursor is in, given the line up to the cursor, or null when
 * the cursor is in code. Suggestions start as soon as the marker is typed.
 */
export function commentBeingTyped(
  lineBeforeCursor: string,
  language: CodeLanguage,
): CommentInProgress | null {
  let best: CommentInProgress | null = null;
  let bestAt = Infinity;
  for (const marker of markersFor(language)) {
    const at = commentStart(lineBeforeCursor, marker);
    if (at === -1 || at >= bestAt) {
      continue;
    }
    const rest = lineBeforeCursor.slice(at + marker.length);
    if (marker === '/*' && rest.includes('*/')) {
      continue;
    }
    // Right after the marker, or after a space; "////" dividers stay quiet.
    if (rest !== '' && !/^\s/.test(rest)) {
      continue;
    }
    best = { marker, typed: rest.replace(/^\s+/, '') };
    bestAt = at;
  }
  return best;
}

/** What the model is asked: finish this one comment for this problem and this code. */
export function buildCommentPrompt(request: CommentRequest): string {
  const before = request.before.slice(-MAX_CONTEXT_CHARS);
  const after = request.after.slice(0, MAX_CONTEXT_CHARS / 2);
  const problem = request.problem
    ? [
        `Problem: ${request.problem.title}`,
        request.problem.statement.slice(0, MAX_STATEMENT_CHARS),
        `Input: ${request.problem.inputFormat}`,
        `Output: ${request.problem.outputFormat}`,
      ].join('\n')
    : 'No problem is open; infer the intent from the code.';
  return [
    problem,
    '',
    `Language: ${request.language}. Code, with <CURSOR> where the student is typing:`,
    '```',
    `${before}<CURSOR>${after}`,
    '```',
    `The student has typed this much of the comment: "${request.typed}"`,
    'Reply with only the words that complete this comment, on one line: a hint for this step, not the whole solution.',
  ].join('\n');
}

export const COMMENT_SYSTEM_PROMPT = [
  'You complete code comments for a student solving a programming problem.',
  'Read the problem and the code, work out what the next lines do or should do,',
  'and finish the comment the student started so it explains that step.',
  'Give a hint for this step only (the idea, the technique or what to check next),',
  'never the full solution, never code, formulas to paste or the final answer.',
  'Write in the language of the problem statement (Romanian if it is Romanian).',
  'Return only the missing words, no comment marker, no quotes, one short line.',
].join(' ');

/** One clean line to show after the cursor, without the words already typed. */
export function cleanCommentSuggestion(raw: string, typed: string): string {
  let line = (raw.split('\n').find((part) => part.trim() !== '') ?? '').trim();
  line = line.replace(/^(\/\/|\/\*|#)\s*/, '').replace(/\s*\*\/$/, '');
  line = line.replace(/^["'`]+|["'`]+$/g, '').trim();
  const head = typed.trim();
  if (head && line.toLowerCase().startsWith(head.toLowerCase())) {
    line = line.slice(head.length).trim();
  }
  return line.slice(0, MAX_COMMENT_SUGGESTION);
}
