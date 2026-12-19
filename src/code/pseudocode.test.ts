import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  compilePseudocode,
  pseudocodeToJavaScript,
  runPseudocode,
  runnableProgram,
  shownRunLanguage,
} from './pseudocode';

/** BAC 2020, Subiectul al II-lea, 1: as copied from the subject, box drawings and all. */
const BAC_2020 = `citeşte n
 (număr natural)
x←5
┌repetă
│ cn←n; n←0; p←1
│┌repetă
││ c←cn%10
││┌dacă c=x atunci c←5-c
││└■
││ n←c*p+n; cn←[cn/10]; p←p*10
│└până când cn=0
│ x←x-1
└până când x=0
scrie n`;

describe('pseudocode', () => {
  it('runs a BAC subject written with box drawings', () => {
    expect(runPseudocode(BAC_2020, '5174')).toEqual({ out: '474', err: null });
  });

  it('runs the same algorithm with pentru and plain indentation', () => {
    const source = `citeste n (numar natural)
pentru x <- 5, 1, -1 executa
    cn <- n; n <- 0; p <- 1
    repeta
        c <- cn % 10
        daca c = x atunci c <- 5 - c
        n <- c * p + n; cn <- [cn / 10]; p <- p * 10
    pana cand cn = 0
scrie n`;
    expect(runPseudocode(source, '5174').out).toBe('474');
  });

  it('runs cât timp, dacă … altfel … ■ and writes text', () => {
    const source = `citește a, b
cât timp b ≠ 0 execută
   r ← a % b
   a ← b
   b ← r
■
dacă a = 1 atunci
   scrie 'prime intre ele'
altfel
   scrie 'cmmdc=', a
■`;
    expect(runPseudocode(source, '12 18').out).toBe('cmmdc=6');
    expect(runPseudocode(source, '7 9').out).toBe('prime intre ele');
  });

  it('chains altfel dacă', () => {
    const source = `citeste x
daca x < 0 atunci
  scrie 'negativ'
altfel daca x = 0 atunci
  scrie 'zero'
altfel
  scrie 'pozitiv'
■`;
    expect(['-3', '0', '4'].map((input) => runPseudocode(source, input).out)).toEqual([
      'negativ',
      'zero',
      'pozitiv',
    ]);
  });

  it('runs execută … cât timp, swaps, and the exam operators', () => {
    const source = `a ← 7; b ← 2
a ↔ b
i ← 0
execută
   i ← i + 1
cât timp i < 3
scrie a, ' ', b, ' ', i, ' ', 7 / 2, ' ', [7 / 2], ' ', |2 - 9|, ' ', 3 ≤ 4 și not (1 = 2)`;
    expect(runPseudocode(source).out).toBe('2 7 3 3.5 3 7 true');
  });

  it('runs a nested block of box drawings with altfel', () => {
    const source = `citeşte n
s←0
┌pentru i←1,n execută
│┌dacă i%2=0 atunci
││ s←s+i
│├altfel
││ s←s-i
│└■
└■
scrie s`;
    expect(runPseudocode(source, '5').out).toBe('-3');
  });

  it('reports a missing word with its line', () => {
    const compiled = compilePseudocode('citeste n\ndaca n > 0\n  scrie n\n■');
    expect(compiled).toEqual({ ok: false, error: 'Linia 2: după «dacă» lipsește «atunci»' });
  });

  it('reports a variable read before it has a value', () => {
    expect(runPseudocode('scrie x + 1')).toEqual({
      out: '',
      err: 'Linia 1: variabila «x» nu are încă nicio valoare',
    });
  });

  it('stops a loop that never ends', () => {
    const result = runPseudocode('i ← 1\ncât timp i > 0 execută\n  i ← i + 1\n■', '', 1000);
    expect(result.err).toMatch(/nu se mai oprește/);
  });

  it('becomes a Node program that reads standard input', () => {
    const program = runnableProgram({ language: 'pseudocode', code: BAC_2020, stdin: '5174' });
    expect(program.language).toBe('javascript');
    expect(runnableProgram(program)).toBe(program);
    const out = execFileSync(process.execPath, ['-e', program.code], { input: '5174' });
    expect(out.toString()).toBe('474');
  });

  it('turns a translation error into a program that fails with the reason', () => {
    const code = pseudocodeToJavaScript('x ← ');
    expect(() =>
      execFileSync(process.execPath, ['-e', code], { stdio: ['pipe', 'pipe', 'pipe'] }),
    ).toThrow(/Eroare în pseudocod\. Linia 1/);
  });

  it('leaves other languages alone', () => {
    const request = { language: 'cpp', code: 'int main(){}' };
    expect(runnableProgram(request)).toBe(request);
  });

  it('labels a run Pseudocod while the shared editor is on pseudocode', () => {
    expect(shownRunLanguage('javascript', 'pseudocode')).toBe('pseudocode');
    expect(shownRunLanguage('javascript', 'javascript')).toBe('javascript');
    expect(shownRunLanguage('cpp', 'pseudocode')).toBe('cpp');
  });
});
