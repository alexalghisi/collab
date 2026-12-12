import type { CodeLanguage } from './languages';
import {
  isWorkspaceFileName,
  MAX_FILE_BYTES,
  normalizeWorkspaceFiles,
  type WorkspaceFile,
} from './workspaceFiles';

/**
 * Wandbox returns only what a program prints, not the files it writes. To show
 * `date.out` in the Files list, the program is given a few extra lines that run
 * after it has finished (and its streams are closed): they print every file in
 * the working directory, hex-encoded, between two marker lines. The marker is
 * removed from the output before anyone sees it.
 */
export const FILE_CAPTURE_LANGUAGES: ReadonlySet<CodeLanguage> = new Set(['cpp', 'python']);

/** Files Wandbox itself puts next to the program. */
const SANDBOX_FILES = new Set(['prog.exe', 'prog.cc', 'prog.cpp', 'prog.py', 'prog']);

export function newCaptureMarker(random: () => number = Math.random): string {
  const nonce = Array.from({ length: 4 }, () =>
    Math.floor(random() * 0x10000)
      .toString(16)
      .padStart(4, '0'),
  ).join('');
  return `@@COLLAB-FILES-${nonce}@@`;
}

/** True when the code may write a file, so the run must go where files can be read back. */
export function mayWriteFiles(language: CodeLanguage, code: string): boolean {
  if (language === 'cpp') {
    return /\b(ofstream|fstream|fopen|freopen|FILE\s*\*)\b|\bfopen\s*\(/.test(code);
  }
  if (language === 'python') {
    return /\bopen\s*\(/.test(code);
  }
  return false;
}

function cppCapture(marker: string): string {
  return `
#include <dirent.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
static void collab__out(const char* s, size_t n) {
  while (n > 0) { ssize_t k = ::write(1, s, n); if (k <= 0) return; s += k; n -= (size_t)k; }
}
__attribute__((destructor)) static void collab__dump_files() {
  static const char hex[] = "0123456789abcdef";
  ::fflush(stdout);
  DIR* dir = ::opendir(".");
  if (!dir) return;
  collab__out("\\n${marker}\\n", ${marker.length + 2});
  struct dirent* entry;
  while ((entry = ::readdir(dir)) != NULL) {
    struct stat info;
    if (entry->d_name[0] == '.' || ::strncmp(entry->d_name, "prog.", 5) == 0) continue;
    if (::stat(entry->d_name, &info) != 0 || !S_ISREG(info.st_mode)) continue;
    if (info.st_size > ${MAX_FILE_BYTES}) continue;
    FILE* file = ::fopen(entry->d_name, "rb");
    if (!file) continue;
    collab__out(entry->d_name, ::strlen(entry->d_name));
    collab__out(" ", 1);
    unsigned char buffer[4096];
    char encoded[8192];
    size_t got;
    while ((got = ::fread(buffer, 1, sizeof buffer, file)) > 0) {
      for (size_t i = 0; i < got; i++) { encoded[2 * i] = hex[buffer[i] >> 4]; encoded[2 * i + 1] = hex[buffer[i] & 15]; }
      collab__out(encoded, 2 * got);
    }
    ::fclose(file);
    collab__out("\\n", 1);
  }
  ::closedir(dir);
  collab__out("${marker}\\n", ${marker.length + 1});
}
`;
}

function pythonCapture(marker: string): string {
  return `

def _collab_dump_files():
    import gc as _gc, io as _io, os as _os, sys as _sys
    for _f in _gc.get_objects():
        try:
            if isinstance(_f, _io.IOBase) and not _f.closed and _f not in (_sys.stdout, _sys.stderr, _sys.stdin):
                _f.flush()
        except Exception:
            pass
    _sys.stdout.flush()
    _out = ["\\n${marker}\\n"]
    for _name in sorted(_os.listdir(".")):
        try:
            if _name.startswith((".", "prog.")) or not _os.path.isfile(_name) or _os.path.getsize(_name) > ${MAX_FILE_BYTES}:
                continue
            with open(_name, "rb") as _h:
                _out.append(_name + " " + _h.read().hex() + "\\n")
        except Exception:
            pass
    _out.append("${marker}\\n")
    _sys.stdout.write("".join(_out))
    _sys.stdout.flush()
import atexit as _collab_atexit
_collab_atexit.register(_collab_dump_files)
`;
}

/**
 * The program as sent to the sandbox. The extra lines go after the student's
 * code, so compiler errors and tracebacks keep their line numbers.
 */
export function withFileCapture(language: CodeLanguage, code: string, marker: string): string {
  if (language === 'cpp') {
    return `${code}\n${cppCapture(marker)}`;
  }
  if (language === 'python') {
    // Registered last, atexit runs it first: after the program, before files are torn down.
    return `${code}\n${pythonCapture(marker)}`;
  }
  return code;
}

function decodeHex(hex: string): string | null {
  if (hex.length % 2 !== 0 || /[^0-9a-f]/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  }
  if (bytes.includes(0)) {
    return null;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export interface CapturedRun {
  /** What the program printed, without the capture block. */
  readonly stdout: string;
  /** Files the program created or changed, as text. */
  readonly files: WorkspaceFile[];
}

/** Splits the capture block off the output and keeps the files the run produced. */
export function extractCapturedFiles(
  stdout: string,
  marker: string,
  submitted: readonly WorkspaceFile[],
): CapturedRun {
  const open = stdout.indexOf(`\n${marker}\n`);
  if (open === -1) {
    return { stdout, files: [] };
  }
  const bodyStart = open + marker.length + 2;
  const close = stdout.indexOf(`${marker}\n`, bodyStart);
  const body = stdout.slice(bodyStart, close === -1 ? undefined : close);
  const after = close === -1 ? '' : stdout.slice(close + marker.length + 1);
  const original = new Map(submitted.map((file) => [file.name, file.content]));
  const files: WorkspaceFile[] = [];
  for (const line of body.split('\n')) {
    const space = line.indexOf(' ');
    if (space <= 0) {
      continue;
    }
    const name = line.slice(0, space);
    if (!isWorkspaceFileName(name) || SANDBOX_FILES.has(name)) {
      continue;
    }
    const content = decodeHex(line.slice(space + 1));
    if (content === null || content === original.get(name)) {
      continue;
    }
    files.push({ name, content });
  }
  return { stdout: stdout.slice(0, open) + after, files: normalizeWorkspaceFiles(files) };
}
