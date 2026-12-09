import { describe, expect, it } from 'vitest';
import {
  COMPILER_EXPLORER_URL,
  ExplorerUnavailableError,
  runOnCompilerExplorer,
} from './compilerExplorer';

const request = {
  language: 'cpp' as const,
  code: 'int main(){return 0;}',
  stdin: '2050',
  files: [],
};

function answer(body: unknown, status = 200) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fetchImpl = (async (url, init) => {
    calls.push({
      url: String(url),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
  return Object.assign(fetchImpl, { calls });
}

describe('runOnCompilerExplorer', () => {
  it('sends the code, the input and C++17 flags to gcc 13.2', async () => {
    const fetchImpl = answer({ code: 0, didExecute: true, stdout: [{ text: '0' }], stderr: [] });

    const run = await runOnCompilerExplorer(request, fetchImpl);

    const [call] = fetchImpl.calls;
    expect(call?.url).toBe(`${COMPILER_EXPLORER_URL}/g132/compile`);
    expect(call?.body.source).toBe(request.code);
    const options = call?.body.options as {
      userArguments: string;
      executeParameters: { stdin: string };
      filters: { execute: boolean };
    };
    expect(options.userArguments).toContain('-std=c++17');
    expect(options.executeParameters.stdin).toBe('2050');
    expect(options.filters.execute).toBe(true);
    expect(run).toEqual({
      exitCode: 0,
      timedOut: false,
      stdout: '0\n',
      stderr: '',
      compileError: null,
    });
  });

  it('reports a failed build with readable diagnostics', async () => {
    const fetchImpl = answer({
      code: -1,
      didExecute: false,
      stderr: [{ text: 'Build failed' }],
      buildResult: {
        code: 1,
        stderr: [{ text: "\u001b[01m\u001b[K<source>:2:21:\u001b[m\u001b[K error: expected ';'" }],
      },
    });

    const run = await runOnCompilerExplorer(request, fetchImpl);

    expect(run.exitCode).toBe(1);
    expect(run.compileError).toBe("<source>:2:21: error: expected ';'\n");
    expect(run.stdout).toBe('');
  });

  it('treats a program killed for running too long as a timeout', async () => {
    const fetchImpl = answer({
      code: 143,
      didExecute: true,
      timedOut: true,
      stdout: [],
      stderr: [{ text: '' }, { text: 'Killed - processing time exceeded' }],
    });

    const run = await runOnCompilerExplorer(request, fetchImpl);

    expect(run.timedOut).toBe(true);
    expect(run.exitCode).toBeNull();
  });

  it('keeps a runtime error as the program’s own exit code', async () => {
    const fetchImpl = answer({
      code: 1,
      didExecute: true,
      stdout: [{ text: 'partial' }],
      stderr: [{ text: 'Traceback (most recent call last):' }],
    });

    const run = await runOnCompilerExplorer({ ...request, language: 'python' }, fetchImpl);

    expect(fetchImpl.calls[0]?.url).toBe(`${COMPILER_EXPLORER_URL}/python312/compile`);
    expect(run.exitCode).toBe(1);
    expect(run.stdout).toBe('partial\n');
    expect(run.stderr).toContain('Traceback');
  });

  it('gives way to another service when it is busy, unreadable or did not run', async () => {
    await expect(runOnCompilerExplorer(request, answer('busy', 429))).rejects.toBeInstanceOf(
      ExplorerUnavailableError,
    );
    await expect(runOnCompilerExplorer(request, answer('<html>'))).rejects.toBeInstanceOf(
      ExplorerUnavailableError,
    );
    await expect(
      runOnCompilerExplorer(request, answer({ code: 0, didExecute: false })),
    ).rejects.toBeInstanceOf(ExplorerUnavailableError);
  });

  it('gives way when it cannot be reached', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await expect(runOnCompilerExplorer(request, fetchImpl)).rejects.toBeInstanceOf(
      ExplorerUnavailableError,
    );
  });

  it('refuses a language it cannot execute', async () => {
    await expect(
      runOnCompilerExplorer({ ...request, language: 'javascript' }, answer({})),
    ).rejects.toBeInstanceOf(ExplorerUnavailableError);
  });
});
