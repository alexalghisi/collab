import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { RateLimiter } from '../execution/RateLimiter';
import { commentRouter } from './commentRouter';

describe('the comment suggestion endpoint', () => {
  let http: Server;
  let base: string;
  const prompts: string[] = [];

  const serve = async (
    model: ((system: string, prompt: string) => Promise<string>) | null,
    limiter?: RateLimiter,
  ) => {
    const app = express();
    app.use(express.json());
    app.use(commentRouter({ model, limiter }));
    http = app.listen(0);
    await once(http, 'listening');
    base = `http://localhost:${(http.address() as AddressInfo).port}`;
  };

  const ask = (body: unknown) =>
    fetch(`${base}/code/comment`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  const valid = {
    language: 'cpp',
    before: 'int main() {\n  // citim ',
    after: '\n}',
    problem: {
      title: 'Pereche de valoare maximă',
      statement: 'Numim pereche două celule consecutive.',
      inputFormat: 'n, apoi n numere',
      outputFormat: 'valoarea maximă',
    },
  };

  afterEach(async () => {
    prompts.length = 0;
    http.close();
    await once(http, 'close');
  });

  it('completes the comment from the problem and the code', async () => {
    await serve(async (_system, prompt) => {
      prompts.push(prompt);
      return '// citim n si cele n elemente ale tabloului';
    });
    const response = await ask(valid);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ suggestion: 'n si cele n elemente ale tabloului' });
    expect(prompts[0]).toContain('Pereche de valoare maximă');
  });

  it('answers with nothing when the cursor is not in a comment, without asking the model', async () => {
    await serve(async (_system, prompt) => {
      prompts.push(prompt);
      return 'x';
    });
    const response = await ask({ ...valid, before: 'int main() {\n  cin >> n' });
    expect(await response.json()).toEqual({ suggestion: '' });
    expect(prompts).toEqual([]);
  });

  it('rejects a malformed request', async () => {
    await serve(async () => 'x');
    expect((await ask({ language: 'cobol', before: '// a', after: '' })).status).toBe(400);
    expect((await ask({ language: 'cpp', before: 5, after: '' })).status).toBe(400);
  });

  it('says it is unavailable when no AI key is configured', async () => {
    await serve(null);
    expect((await ask(valid)).status).toBe(503);
  });

  it('slows down a client that asks too often', async () => {
    await serve(async () => 'ok', new RateLimiter({ burst: 1, refillMs: 60_000 }));
    expect((await ask(valid)).status).toBe(200);
    expect((await ask(valid)).status).toBe(429);
  });

  it('turns a model failure into an empty suggestion', async () => {
    await serve(async () => {
      throw new Error('quota');
    });
    const response = await ask(valid);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ suggestion: '' });
  });
});
