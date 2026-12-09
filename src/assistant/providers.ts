import { generateText } from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { parseActions, type AssistantModel } from './types';

export type AssistantProvider = 'openai' | 'anthropic' | 'google';

const SYSTEM = [
  'You are the meeting assistant for a video call.',
  'Answer only from the supplied context. If the context does not say, say you do not know.',
  'When the question asks for action items or decisions, end with a JSON array of',
  '{ "type": "action_item" | "decision", "text": string, "owner": string | null }',
  'on its own, after a line that reads ACTIONS. Conversational answers stay plain text.',
].join(' ');

/**
 * One calling shape for OpenAI, Claude and Gemini. The rest of the assistant
 * never imports a provider package.
 */
export function createSdkModel(provider: AssistantProvider, apiKey: string): AssistantModel {
  const model = languageModel(provider, apiKey);
  return {
    async complete(prompt, context) {
      const result = await generateText({
        model,
        system: SYSTEM,
        prompt: `${prompt}\n\n${context}`,
      });
      return splitAnswer(result.text);
    },
  };
}

/** The provider and key the server is configured with, preferring ASSISTANT_PROVIDER. */
export function providerFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): { provider: AssistantProvider; apiKey: string } | null {
  const keys: Record<AssistantProvider, string | undefined> = {
    openai: env.OPENAI_API_KEY?.trim(),
    anthropic: env.ANTHROPIC_API_KEY?.trim(),
    google: env.GOOGLE_GENERATIVE_AI_API_KEY?.trim(),
  };
  const named = (env.ASSISTANT_PROVIDER ?? '').trim() as AssistantProvider | '';
  if (named && keys[named]) {
    return { provider: named, apiKey: keys[named] as string };
  }
  for (const provider of ['openai', 'anthropic', 'google'] as const) {
    const apiKey = keys[provider];
    if (apiKey) {
      return { provider, apiKey };
    }
  }
  return null;
}

export function createSdkModelFromEnv(env: NodeJS.ProcessEnv = process.env): AssistantModel | null {
  const picked = providerFromEnv(env);
  return picked ? createSdkModel(picked.provider, picked.apiKey) : null;
}

/** A short, fast completion: system prompt in, one answer out. */
export type QuickTextModel = (system: string, prompt: string) => Promise<string>;

export function createQuickTextModelFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): QuickTextModel | null {
  const picked = providerFromEnv(env);
  if (!picked) {
    return null;
  }
  const model = quickModel(picked.provider, picked.apiKey);
  return async (system, prompt) => {
    const result = await generateText({
      model,
      system,
      prompt,
      maxOutputTokens: 60,
      temperature: 0.2,
    });
    return result.text;
  };
}

function quickModel(provider: AssistantProvider, apiKey: string) {
  switch (provider) {
    case 'anthropic':
      return createAnthropic({ apiKey })('claude-haiku-4-5');
    case 'google':
      return createGoogleGenerativeAI({ apiKey })('gemini-flash-latest');
    default:
      return createOpenAI({ apiKey })('gpt-4o-mini');
  }
}

function languageModel(provider: AssistantProvider, apiKey: string) {
  switch (provider) {
    case 'anthropic':
      return createAnthropic({ apiKey })('claude-sonnet-4-20250514');
    case 'google':
      return createGoogleGenerativeAI({ apiKey })('gemini-2.0-flash');
    default:
      return createOpenAI({ apiKey })('gpt-4o-mini');
  }
}

export function splitAnswer(text: string): {
  text: string;
  actions: ReturnType<typeof parseActions>;
} {
  const marker = text.lastIndexOf('\nACTIONS');
  if (marker === -1) {
    return { text: text.trim(), actions: [] };
  }
  const prose = text.slice(0, marker).trim();
  const raw = text.slice(marker + '\nACTIONS'.length).trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = [];
  }
  return { text: prose, actions: parseActions(parsed) };
}
