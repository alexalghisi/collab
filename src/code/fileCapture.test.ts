import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  extractCapturedFiles,
  mayWriteFiles,
  newCaptureMarker,
  withFileCapture,
} from './fileCapture';

const MARKER = '@@COLLAB-FILES-0123456789abcdef@@';
const hex = (text: string) => Buffer.from(text, 'utf8').toString('hex');

function hasTool(command: string): boolean {
  try {
    execFileSync(command, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function sandbox(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'capture-'));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return dir;
}

describe('extractCapturedFiles', () => {
  it('removes the capture block and returns new or changed files', () => {
    const stdout = `4\n\n${MARKER}\ncuvinte.in ${hex('1\nana\n')}\ncuvinte.out ${hex('4')}\nprog.exe ${hex('bin')}\n${MARKER}\n`;
    const run = extractCapturedFiles(stdout, MARKER, [{ name: 'cuvinte.in', content: '1\nana\n' }]);
    expect(run.stdout).toBe('4\n');
    expect(run.files).toEqual([{ name: 'cuvinte.out', content: '4' }]);
  });

  it('leaves the output alone when the program never reached the end', () => {
    const run = extractCapturedFiles('partial output', MARKER, []);
    expect(run).toEqual({ stdout: 'partial output', files: [] });
  });

  it('skips binary files and names that are not workspace files', () => {
    const stdout = `\n${MARKER}\ndate.out 00ff\n../x ${hex('a')}\nok.txt ${hex('ă')}\n${MARKER}\n`;
    expect(extractCapturedFiles(stdout, MARKER, []).files).toEqual([
      { name: 'ok.txt', content: 'ă' },
    ]);
  });

  it('makes a fresh marker for every run', () => {
    expect(newCaptureMarker()).toMatch(/^@@COLLAB-FILES-[0-9a-f]{16}@@$/);
    expect(newCaptureMarker()).not.toBe(newCaptureMarker());
  });
});

describe('mayWriteFiles', () => {
  it('spots file output in C++ and Python', () => {
    expect(mayWriteFiles('cpp', 'ofstream cout("a.out");')).toBe(true);
    expect(mayWriteFiles('cpp', 'FILE *f = fopen("a.out", "w");')).toBe(true);
    expect(mayWriteFiles('cpp', 'int main() { cout << 1; }')).toBe(false);
    expect(mayWriteFiles('python', 'open("a.out", "w")')).toBe(true);
    expect(mayWriteFiles('python', 'print(1)')).toBe(false);
  });
});

describe.skipIf(!hasTool('g++'))('C++ capture, compiled for real', () => {
  it('returns the .out file a student program writes through `ofstream cout`', () => {
    const code = [
      '#include <fstream>',
      'using namespace std;',
      'ifstream cin("cuvinte.in");',
      'ofstream cout("cuvinte.out");',
      'int main() { int c; cin >> c; cout << c * 7; return 0; }',
    ].join('\n');
    const dir = sandbox({ 'prog.cc': withFileCapture('cpp', code, MARKER), 'cuvinte.in': '3\n' });
    execFileSync('g++', ['-O2', '-o', 'prog.exe', 'prog.cc'], { cwd: dir });
    const stdout = execFileSync('./prog.exe', { cwd: dir, encoding: 'utf8' });
    const run = extractCapturedFiles(stdout, MARKER, [{ name: 'cuvinte.in', content: '3\n' }]);
    expect(run.stdout).toBe('');
    expect(run.files).toEqual([{ name: 'cuvinte.out', content: '21' }]);
  });

  it('keeps what the program prints and its compile errors keep their line numbers', () => {
    const dir = sandbox({
      'prog.cc': withFileCapture(
        'cpp',
        '#include <iostream>\nint main() { std::cout << 5; }',
        MARKER,
      ),
    });
    execFileSync('g++', ['-o', 'prog.exe', 'prog.cc'], { cwd: dir });
    const stdout = execFileSync('./prog.exe', { cwd: dir, encoding: 'utf8' });
    expect(extractCapturedFiles(stdout, MARKER, []).stdout).toBe('5');

    const broken = sandbox({
      'prog.cc': withFileCapture('cpp', 'int main() {\n  oops;\n}', MARKER),
    });
    let message = '';
    try {
      execFileSync('g++', ['-o', 'prog.exe', 'prog.cc'], { cwd: broken, stdio: 'pipe' });
    } catch (error) {
      message = String((error as { stderr: Buffer }).stderr);
    }
    expect(message).toMatch(/prog\.cc:2:/);
  });
});

describe.skipIf(!hasTool('python3'))('Python capture, run for real', () => {
  it('returns a file written without closing it', () => {
    const code = 'g = open("lemne.out", "w")\ng.write("5")\nprint("gata")';
    const dir = sandbox({ 'prog.py': withFileCapture('python', code, MARKER) });
    const stdout = execFileSync('python3', ['prog.py'], { cwd: dir, encoding: 'utf8' });
    const run = extractCapturedFiles(stdout, MARKER, []);
    expect(run.stdout).toBe('gata\n');
    expect(run.files).toEqual([{ name: 'lemne.out', content: '5' }]);
  });
});
