import { timeoutSignal } from '../net/timeoutSignal';
import type { CodeLanguage } from './languages';
import { MAX_OUTPUT_BYTES, type ExecutionRequest } from './execution';

export const COMPILER_EXPLORER_URL = 'https://godbolt.org/api/compiler';

/** One try only: when it fails, the other hosted compiler takes over. */
export const COMPILER_EXPLORER_TIMEOUT_MS = 25_000;

interface ExplorerCompiler {
  readonly id: string;
  readonly lang: string;
  readonly flags: string;
}

/**
 * Languages Compiler Explorer can run. JavaScript and TypeScript are not here:
 * it only compiles them, it does not execute them.
 */
const COMPILERS: Partial<Record<CodeLanguage, ExplorerCompiler>> = {
  cpp: { id: 'g132', lang: 'c++', flags: '-std=c++17 -O2 -fdiagnostics-color=never' },
  python: { id: 'python312', lang: 'python', flags: '' },
  go: { id: 'gl1238', lang: 'go', flags: '' },
};

export function explorerRuns(language: CodeLanguage): boolean {
  return COMPILERS[language] !== undefined;
}

interface Line {
  readonly text?: string;
}

interface ExplorerResult {
  readonly code?: number;
  readonly didExecute?: boolean;
  readonly timedOut?: boolean;
  readonly stdout?: readonly Line[];
  readonly stderr?: readonly Line[];
  readonly buildResult?: {
    readonly code?: number;
    readonly stdout?: readonly Line[];
    readonly stderr?: readonly Line[];
  };
}

export interface ExplorerRun {
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  readonly stdout: string;
  readonly stderr: string;
  readonly compileError: string | null;
}

/** Thrown when Compiler Explorer could not run the program, so another service should try. */
export class ExplorerUnavailableError extends Error {}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

function joinLines(lines: readonly Line[] | undefined): string {
  if (!lines || lines.length === 0) {
    return '';
  }
  return `${lines.map((line) => (line.text ?? '').replace(ANSI, '')).join('\n')}\n`.slice(
    0,
    MAX_OUTPUT_BYTES,
  );
}

const KILLED = /Killed - processing time exceeded|signal: SIGKILL/;

export async function runOnCompilerExplorer(
  request: ExecutionRequest,
  fetchImpl: typeof fetch,
): Promise<ExplorerRun> {
  const compiler = COMPILERS[request.language];
  if (!compiler) {
    throw new ExplorerUnavailableError(`Compiler Explorer cannot run ${request.language}`);
  }
  let response: Response;
  try {
    response = await fetchImpl(`${COMPILER_EXPLORER_URL}/${compiler.id}/compile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        source: request.code,
        lang: compiler.lang,
        allowStoreCodeDebug: false,
        options: {
          userArguments: compiler.flags,
          executeParameters: { args: [], stdin: request.stdin },
          compilerOptions: { executorRequest: true },
          filters: { execute: true },
          tools: [],
          libraries: [],
        },
      }),
      signal: timeoutSignal(COMPILER_EXPLORER_TIMEOUT_MS),
    });
  } catch (cause) {
    throw new ExplorerUnavailableError(`Compiler Explorer could not be reached`, { cause });
  }
  if (!response.ok) {
    throw new ExplorerUnavailableError(`Compiler Explorer answered ${response.status}`);
  }
  let payload: ExplorerResult;
  try {
    payload = (await response.json()) as ExplorerResult;
  } catch (cause) {
    throw new ExplorerUnavailableError('Compiler Explorer sent an answer that could not be read', {
      cause,
    });
  }
  if (typeof payload !== 'object' || payload === null) {
    throw new ExplorerUnavailableError('Compiler Explorer sent an answer that could not be read');
  }

  const build = payload.buildResult;
  if (!payload.didExecute && build && (build.code ?? 0) !== 0) {
    const diagnostics = joinLines(build.stderr) || joinLines(build.stdout);
    return {
      exitCode: build.code ?? 1,
      timedOut: false,
      stdout: '',
      stderr: diagnostics,
      compileError: diagnostics || null,
    };
  }
  if (!payload.didExecute) {
    throw new ExplorerUnavailableError('Compiler Explorer did not run the program');
  }

  const stderr = joinLines(payload.stderr);
  const timedOut = Boolean(payload.timedOut) || KILLED.test(stderr);
  return {
    exitCode: timedOut ? null : (payload.code ?? null),
    timedOut,
    stdout: joinLines(payload.stdout),
    stderr,
    compileError: null,
  };
}
