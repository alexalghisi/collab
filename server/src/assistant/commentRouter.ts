import { Router } from 'express';
import type { QuickTextModel } from '../../../src/assistant/providers';
import { CODE_LANGUAGES, type CodeLanguage } from '../../../src/code/languages';
import {
  buildCommentPrompt,
  cleanCommentSuggestion,
  COMMENT_SYSTEM_PROMPT,
  commentBeingTyped,
  MAX_CONTEXT_CHARS,
  MAX_STATEMENT_CHARS,
  type CommentProblem,
} from '../../../src/code/commentSuggest';
import { RateLimiter } from '../execution/RateLimiter';

export interface CommentRouterOptions {
  readonly model: QuickTextModel | null;
  readonly limiter?: RateLimiter;
}

/** Typing pauses ask often; a bucket per client keeps the AI bill bounded. */
const DEFAULT_LIMITER = () => new RateLimiter({ burst: 20, refillMs: 1500 });
/** Large enough for the trimmed context; anything bigger is not from the editor. */
const MAX_FIELD_CHARS = 20_000;

function text(value: unknown, max = MAX_FIELD_CHARS): string | null {
  return typeof value === 'string' && value.length <= max ? value : null;
}

function problemOf(value: unknown): CommentProblem | null | undefined {
  if (value == null) {
    return null;
  }
  if (typeof value !== 'object') {
    return undefined;
  }
  const raw = value as Record<string, unknown>;
  const title = text(raw.title, 300);
  const statement = text(raw.statement);
  const inputFormat = text(raw.inputFormat ?? '');
  const outputFormat = text(raw.outputFormat ?? '');
  if (title === null || statement === null || inputFormat === null || outputFormat === null) {
    return undefined;
  }
  return {
    title,
    statement: statement.slice(0, MAX_STATEMENT_CHARS),
    inputFormat: inputFormat.slice(0, 1000),
    outputFormat: outputFormat.slice(0, 1000),
  };
}

/** POST /code/comment: finishes the code comment the student is typing. */
export function commentRouter({
  model,
  limiter = DEFAULT_LIMITER(),
}: CommentRouterOptions): Router {
  const router = Router();

  router.post('/code/comment', async (request, response) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const language = body.language as CodeLanguage;
    const before = text(body.before);
    const after = text(body.after);
    const problem = problemOf(body.problem);
    if (
      !CODE_LANGUAGES.includes(language) ||
      before === null ||
      after === null ||
      problem === undefined
    ) {
      response.status(400).json({ error: 'Invalid comment request.' });
      return;
    }
    if (!model) {
      response.status(503).json({ error: 'AI suggestions are not configured on this server.' });
      return;
    }
    const line = before.slice(before.lastIndexOf('\n') + 1);
    const comment = commentBeingTyped(line, language);
    if (!comment) {
      response.json({ suggestion: '' });
      return;
    }
    if (!limiter.take([`client:${request.ip ?? 'unknown'}`])) {
      response.status(429).json({ error: 'Too many suggestions; slow down.' });
      return;
    }
    try {
      const prompt = buildCommentPrompt({
        language,
        problem,
        before: before.slice(-MAX_CONTEXT_CHARS),
        after: after.slice(0, MAX_CONTEXT_CHARS),
        typed: comment.typed,
      });
      const raw = await model(COMMENT_SYSTEM_PROMPT, prompt);
      response.json({ suggestion: cleanCommentSuggestion(raw, comment.typed) });
    } catch (error) {
      console.warn('comment suggestion failed', error);
      response.json({ suggestion: '' });
    }
  });

  return router;
}
