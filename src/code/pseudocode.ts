/**
 * Runs the pseudocode of the Romanian baccalaureate (BAC) exam.
 *
 * Pseudocode is translated to a JavaScript program, which then runs where the
 * other languages run. Both ways of writing blocks are understood: the exam's
 * box drawings (┌ │ └ ■), as copied from a subject, and plain indentation.
 *
 *   citește n (număr natural)        read; a parenthesis after it is a comment
 *   scrie a, ' ', b                  write, with no line break of its own
 *   x ← e   x <- e   x := e          assignment;  a ↔ b  a <-> b  swaps
 *   dacă c atunci … [altfel …] ■
 *   cât timp c execută … ■
 *   pentru i ← a, b[, pas] execută … ■
 *   repetă … până când c
 *   execută … cât timp c
 *   [x] integer part, |x| absolute value, / real division, % remainder,
 *   =  ≠ <> !=  <  ≤ <=  >  ≥ >=,  și  sau  not
 */

type Token =
  | { readonly t: 'num'; readonly v: string }
  | { readonly t: 'str'; readonly v: string }
  | { readonly t: 'id'; readonly v: string; readonly k: string }
  | { readonly t: 'op'; readonly v: string };

interface Line {
  readonly no: number;
  readonly col: number;
  readonly toks: readonly Token[];
}

class PseudocodeError extends Error {
  constructor(
    readonly line: number,
    message: string,
  ) {
    super(message);
  }
}

/** Lower case without diacritics, so `dacă`, `daca` and `DACĂ` are the same word. */
const fold = (word: string): string => word.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Characters that draw the structure of a block in an exam subject, not code. */
const DECORATION = new Set('│|┃┆┇┊┋║┌┍┎┏└┕┖┗├┝┞┟┠┡┢┣╔╚╠╓╙╟╒╘╞─━═┐┘┤╗╝╣');

/** Longest first, so `<-` wins over `<` and `<->` over `<-`. */
const OPERATORS: readonly (readonly [string, string])[] = [
  ['<->', 'SWAP'],
  ['<-', 'ASSIGN'],
  [':=', 'ASSIGN'],
  ['<=', '<='],
  ['>=', '>='],
  ['<>', '!='],
  ['!=', '!='],
  ['==', '='],
  ['&&', 'AND'],
  ['||', 'OR'],
  ['←', 'ASSIGN'],
  ['↔', 'SWAP'],
  ['≤', '<='],
  ['≥', '>='],
  ['≠', '!='],
  ['=', '='],
  ['<', '<'],
  ['>', '>'],
  ['+', '+'],
  ['-', '-'],
  ['−', '-'],
  ['*', '*'],
  ['×', '*'],
  ['·', '*'],
  ['/', '/'],
  ['÷', '/'],
  ['%', '%'],
  ['(', '('],
  [')', ')'],
  ['[', '['],
  [']', ']'],
  ['⌊', '['],
  ['⌋', ']'],
  [',', ','],
  [';', ';'],
  ['|', '|'],
  ['!', '!'],
  ['■', '■'],
  ['√', '√'],
];

const QUOTES: Record<string, string> = {
  "'": "'’",
  '"': '"”',
  '‘': "’'",
  '’': "’'",
  '“': '”"',
  '„': '”"',
  '”': '”"',
};

const KEYWORDS = new Set([
  'citeste',
  'scrie',
  'daca',
  'atunci',
  'altfel',
  'cat',
  'cit',
  'timp',
  'executa',
  'pentru',
  'repeta',
  'pana',
  'pina',
  'cand',
  'cind',
  'si',
  'sau',
  'and',
  'or',
  'not',
  'non',
  'div',
  'mod',
  'sfarsit',
  'sf',
]);

const FUNCTIONS: Record<string, string> = {
  sqrt: 'Math.sqrt',
  radical: 'Math.sqrt',
  abs: 'Math.abs',
  modul: 'Math.abs',
  min: 'Math.min',
  max: 'Math.max',
};

function tokenize(text: string, line: number): Token[] {
  const toks: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (text.startsWith('//', i)) {
      break;
    }
    const number = /^\d+(\.\d+)?/.exec(text.slice(i));
    if (number) {
      toks.push({ t: 'num', v: number[0] });
      i += number[0].length;
      continue;
    }
    if (ch in QUOTES) {
      const closers = QUOTES[ch];
      let end = i + 1;
      while (end < text.length && !closers.includes(text[end])) {
        end += 1;
      }
      if (end >= text.length) {
        throw new PseudocodeError(line, 'un text între ghilimele nu este închis');
      }
      toks.push({ t: 'str', v: text.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    const word = /^[\p{L}_][\p{L}\p{M}\p{N}_]*/u.exec(text.slice(i));
    if (word) {
      toks.push({ t: 'id', v: word[0], k: fold(word[0]) });
      i += word[0].length;
      continue;
    }
    const operator = OPERATORS.find(([symbol]) => text.startsWith(symbol, i));
    if (operator) {
      toks.push({ t: 'op', v: operator[1] });
      i += operator[0].length;
      continue;
    }
    throw new PseudocodeError(line, `nu înțeleg caracterul «${ch}»`);
  }
  return toks;
}

function splitLines(source: string): Line[] {
  const lines: Line[] = [];
  source.split(/\r?\n/).forEach((raw, index) => {
    const text = raw.replace(/\t/g, '    ');
    let col = 0;
    while (col < text.length && (/\s/.test(text[col]) || DECORATION.has(text[col]))) {
      col += 1;
    }
    const toks = tokenize(text.slice(col), index + 1);
    // No statement starts with a bracket: a line like `(număr natural)` is the
    // remark that wrapped below `citește n` in the subject.
    if (toks.length > 0 && !isOp(toks[0], '(')) {
      lines.push({ no: index + 1, col, toks });
    }
  });
  return lines;
}

const kw = (toks: readonly Token[], index: number): string | null => {
  const tok = toks[index];
  return tok?.t === 'id' ? tok.k : null;
};

const isOp = (tok: Token | undefined, value: string): boolean => tok?.t === 'op' && tok.v === value;

const isCloser = (toks: readonly Token[]): boolean =>
  isOp(toks[0], '■') || kw(toks, 0) === 'sfarsit' || kw(toks, 0) === 'sf';

const isUntil = (toks: readonly Token[]): boolean =>
  (kw(toks, 0) === 'pana' || kw(toks, 0) === 'pina') &&
  (kw(toks, 1) === 'cand' || kw(toks, 1) === 'cind');

const isWhileWord = (toks: readonly Token[], index = 0): boolean =>
  (kw(toks, index) === 'cat' || kw(toks, index) === 'cit') && kw(toks, index + 1) === 'timp';

/** `cât timp c` with no `execută` ends an `execută … cât timp c` loop. */
const isWhileCloser = (toks: readonly Token[]): boolean =>
  isWhileWord(toks) && !toks.some((tok) => tok.t === 'id' && tok.k === 'executa');

const isContinuation = (toks: readonly Token[]): boolean =>
  kw(toks, 0) === 'altfel' || isCloser(toks) || isUntil(toks) || isWhileCloser(toks);

/** Index of the first `word` outside brackets, or -1. */
function findWord(toks: readonly Token[], word: string, from = 0): number {
  let depth = 0;
  for (let i = from; i < toks.length; i += 1) {
    const tok = toks[i];
    if (tok.t === 'op' && (tok.v === '(' || tok.v === '[')) {
      depth += 1;
    } else if (tok.t === 'op' && (tok.v === ')' || tok.v === ']')) {
      depth -= 1;
    } else if (depth === 0 && tok.t === 'id' && tok.k === word) {
      return i;
    }
  }
  return -1;
}

function splitTopLevel(toks: readonly Token[], separator: string): Token[][] {
  const parts: Token[][] = [[]];
  let depth = 0;
  for (const tok of toks) {
    if (tok.t === 'op' && (tok.v === '(' || tok.v === '[')) {
      depth += 1;
    } else if (tok.t === 'op' && (tok.v === ')' || tok.v === ']')) {
      depth -= 1;
    }
    if (depth === 0 && isOp(tok, separator)) {
      parts.push([]);
    } else {
      parts[parts.length - 1].push(tok);
    }
  }
  return parts.filter((part) => part.length > 0);
}

const describe = (tok: Token | undefined): string => {
  if (!tok) {
    return 'sfârșitul rândului';
  }
  if (tok.t === 'str') {
    return `«'${tok.v}'»`;
  }
  const names: Record<string, string> = { ASSIGN: '←', SWAP: '↔', AND: 'și', OR: 'sau' };
  return `«${tok.t === 'op' ? (names[tok.v] ?? tok.v) : tok.v}»`;
};

interface LValue {
  readonly get: string;
  readonly set: (value: string) => string;
}

/** Reads one expression or l-value from a run of tokens. */
class Cursor {
  private pos = 0;

  constructor(
    private readonly toks: readonly Token[],
    private readonly line: number,
  ) {}

  get done(): boolean {
    return this.pos >= this.toks.length;
  }

  peek(): Token | undefined {
    return this.toks[this.pos];
  }

  rest(): Token[] {
    return this.toks.slice(this.pos);
  }

  fail(message: string): never {
    throw new PseudocodeError(this.line, message);
  }

  takeOp(value: string): boolean {
    if (isOp(this.peek(), value)) {
      this.pos += 1;
      return true;
    }
    return false;
  }

  takeWord(...words: string[]): string | null {
    const tok = this.peek();
    if (tok?.t === 'id' && words.includes(tok.k)) {
      this.pos += 1;
      return tok.k;
    }
    return null;
  }

  expectOp(value: string, shown = value): void {
    if (!this.takeOp(value)) {
      this.fail(`aștept «${shown}», dar găsesc ${describe(this.peek())}`);
    }
  }

  end(): void {
    if (!this.done) {
      this.fail(`nu înțeleg ${describe(this.peek())} aici`);
    }
  }

  lvalue(): LValue {
    const tok = this.peek();
    if (tok?.t !== 'id' || KEYWORDS.has(tok.k)) {
      this.fail(`aștept numele unei variabile, dar găsesc ${describe(tok)}`);
    }
    this.pos += 1;
    const name = JSON.stringify(tok.v);
    if (this.takeOp('[')) {
      const index = this.expression();
      this.expectOp(']');
      return {
        get: `__ga(${name}, ${index})`,
        set: (value) => `__arr(${name})[__ix(${index})] = ${value};`,
      };
    }
    return { get: `__g(${name})`, set: (value) => `V[${name}] = ${value};` };
  }

  expression(): string {
    return this.or();
  }

  private or(): string {
    let left = this.and();
    while (this.takeWord('sau', 'or') || this.takeOp('OR')) {
      left = `(${left} || ${this.and()})`;
    }
    return left;
  }

  private and(): string {
    let left = this.not();
    while (this.takeWord('si', 'and') || this.takeOp('AND')) {
      left = `(${left} && ${this.not()})`;
    }
    return left;
  }

  private not(): string {
    if (this.takeWord('not', 'non') || this.takeOp('!')) {
      return `!(${this.not()})`;
    }
    return this.comparison();
  }

  private comparison(): string {
    let left = this.sum();
    for (;;) {
      const tok = this.peek();
      const js =
        tok?.t === 'op'
          ? { '=': '==', '!=': '!=', '<': '<', '>': '>', '<=': '<=', '>=': '>=' }[tok.v]
          : undefined;
      if (!js) {
        return left;
      }
      this.pos += 1;
      left = `(${left} ${js} ${this.sum()})`;
    }
  }

  private sum(): string {
    let left = this.product();
    for (;;) {
      if (this.takeOp('+')) {
        left = `(${left} + ${this.product()})`;
      } else if (this.takeOp('-')) {
        left = `(${left} - ${this.product()})`;
      } else {
        return left;
      }
    }
  }

  private product(): string {
    let left = this.unary();
    for (;;) {
      if (this.takeOp('*')) {
        left = `(${left} * ${this.unary()})`;
      } else if (this.takeOp('/')) {
        left = `__div(${left}, ${this.unary()})`;
      } else if (this.takeOp('%') || this.takeWord('mod')) {
        left = `__mod(${left}, ${this.unary()})`;
      } else if (this.takeWord('div')) {
        left = `Math.trunc(__div(${left}, ${this.unary()}))`;
      } else {
        return left;
      }
    }
  }

  private unary(): string {
    if (this.takeOp('-')) {
      return `(-${this.unary()})`;
    }
    if (this.takeOp('+')) {
      return this.unary();
    }
    if (this.takeOp('√')) {
      return `Math.sqrt(${this.unary()})`;
    }
    return this.primary();
  }

  private primary(): string {
    const tok = this.peek();
    if (!tok) {
      this.fail('expresia nu este completă');
    }
    if (tok.t === 'num') {
      this.pos += 1;
      return tok.v;
    }
    if (tok.t === 'str') {
      this.pos += 1;
      return JSON.stringify(tok.v);
    }
    if (this.takeOp('(')) {
      const inner = this.expression();
      this.expectOp(')');
      return `(${inner})`;
    }
    if (this.takeOp('[')) {
      const inner = this.expression();
      this.expectOp(']');
      return `Math.floor(${inner})`;
    }
    if (this.takeOp('|')) {
      const inner = this.expression();
      this.expectOp('|');
      return `Math.abs(${inner})`;
    }
    if (tok.t === 'id' && !KEYWORDS.has(tok.k)) {
      const fn = FUNCTIONS[tok.k];
      if (fn && isOp(this.toks[this.pos + 1], '(')) {
        this.pos += 2;
        const args = [this.expression()];
        while (this.takeOp(',')) {
          args.push(this.expression());
        }
        this.expectOp(')');
        return `${fn}(${args.join(', ')})`;
      }
      return this.lvalue().get;
    }
    return this.fail(`aștept o valoare, dar găsesc ${describe(tok)}`);
  }
}

class Translator {
  private readonly out: string[] = [];
  private index = 0;
  private loops = 0;

  constructor(private readonly lines: readonly Line[]) {}

  translate(): string {
    this.block(-1);
    const stray = this.lines[this.index];
    if (stray) {
      throw new PseudocodeError(
        stray.no,
        `${describe(stray.toks[0])} nu închide nicio structură deschisă`,
      );
    }
    return this.out.join('\n');
  }

  private emit(code: string): void {
    this.out.push(code);
  }

  /** Lines indented past `parentCol`, up to the next altfel, ■ or până când. */
  private block(parentCol: number): void {
    while (this.index < this.lines.length) {
      const line = this.lines[this.index];
      if (line.col <= parentCol || isContinuation(line.toks)) {
        return;
      }
      this.index += 1;
      this.line(line);
    }
  }

  private line(line: Line): void {
    if (this.isHeader(line.toks)) {
      this.statement(line.toks, line, true);
      return;
    }
    for (const part of splitTopLevel(line.toks, ';')) {
      this.statement(part, line, false);
    }
  }

  private isHeader(toks: readonly Token[]): boolean {
    const first = kw(toks, 0);
    return (
      first === 'daca' ||
      first === 'pentru' ||
      first === 'repeta' ||
      first === 'executa' ||
      isWhileWord(toks)
    );
  }

  private next(): Line | undefined {
    return this.lines[this.index];
  }

  /** Takes the ■ that closes a structure opened at `col`, when there is one. */
  private closer(col: number): void {
    const next = this.next();
    if (next && isCloser(next.toks) && next.col >= col) {
      this.index += 1;
    }
  }

  /** The body after `atunci`/`execută`: the rest of the line, or the lines below. */
  private body(rest: readonly Token[], line: Line, allowBlock: boolean): void {
    if (rest.length > 0) {
      this.inline(rest, line);
      return;
    }
    if (!allowBlock) {
      throw new PseudocodeError(line.no, 'structura nu are nicio instrucțiune');
    }
    this.block(line.col);
  }

  private inline(toks: readonly Token[], line: Line): void {
    if (this.isHeader(toks)) {
      this.statement(toks, line, false);
      return;
    }
    for (const part of splitTopLevel(toks, ';')) {
      this.statement(part, line, false);
    }
  }

  private statement(toks: readonly Token[], line: Line, allowBlock: boolean): void {
    const first = kw(toks, 0);
    const at = `__line = ${line.no};`;
    if (first === 'daca') {
      this.ifStatement(toks, line, allowBlock);
    } else if (isWhileWord(toks)) {
      this.whileStatement(toks, line, allowBlock);
    } else if (first === 'pentru') {
      this.forStatement(toks, line, allowBlock);
    } else if (first === 'repeta') {
      this.repeatStatement(toks, line);
    } else if (first === 'executa') {
      this.doWhileStatement(toks, line);
    } else if (first === 'citeste') {
      const cursor = new Cursor(toks.slice(1), line.no);
      do {
        this.emit(`${at} ${cursor.lvalue().set('__rd()')}`);
      } while (cursor.takeOp(','));
      // `citește n (număr natural)`: what follows in brackets only describes the value.
      if (!cursor.done && !isOp(cursor.peek(), '(')) {
        cursor.end();
      }
    } else if (first === 'scrie') {
      const cursor = new Cursor(toks.slice(1), line.no);
      do {
        this.emit(`${at} __w(${cursor.expression()});`);
      } while (cursor.takeOp(','));
      cursor.end();
    } else if (isContinuation(toks)) {
      throw new PseudocodeError(
        line.no,
        `${describe(toks[0])} nu închide nicio structură deschisă`,
      );
    } else {
      const cursor = new Cursor(toks, line.no);
      const target = cursor.lvalue();
      if (cursor.takeOp('ASSIGN')) {
        this.emit(`${at} ${target.set(cursor.expression())}`);
      } else if (cursor.takeOp('SWAP')) {
        const other = cursor.lvalue();
        this.emit(
          `${at} { const __t = ${target.get}; ${target.set(other.get)} ${other.set('__t')} }`,
        );
      } else {
        cursor.fail(
          `nu înțeleg instrucțiunea: după ${describe(toks[0])} aștept «←», dar găsesc ${describe(cursor.peek())}`,
        );
      }
      cursor.end();
    }
  }

  private condition(toks: readonly Token[], line: Line): string {
    if (toks.length === 0) {
      throw new PseudocodeError(line.no, 'lipsește condiția');
    }
    const cursor = new Cursor(toks, line.no);
    const condition = cursor.expression();
    cursor.end();
    return `(__line = ${line.no}, ${condition})`;
  }

  private ifStatement(toks: readonly Token[], line: Line, allowBlock: boolean): void {
    const then = findWord(toks, 'atunci');
    if (then < 0) {
      throw new PseudocodeError(line.no, 'după «dacă» lipsește «atunci»');
    }
    this.emit(`if (${this.condition(toks.slice(1, then), line)}) {`);
    const rest = toks.slice(then + 1);
    const otherwise = findWord(rest, 'altfel');
    if (otherwise >= 0) {
      this.inline(rest.slice(0, otherwise), line);
      this.emit('} else {');
      this.inline(rest.slice(otherwise + 1), line);
      this.emit('}');
      if (allowBlock) {
        this.closer(line.col);
      }
      return;
    }
    this.body(rest, line, allowBlock);
    const next = this.next();
    if (allowBlock && next && kw(next.toks, 0) === 'altfel' && next.col >= line.col) {
      this.index += 1;
      this.emit('} else {');
      const elseToks = next.toks.slice(1);
      if (kw(elseToks, 0) === 'daca') {
        // `altfel dacă …`: the nested structure takes the ■ that closes the chain.
        this.ifStatement(elseToks, { ...next, toks: elseToks }, true);
        this.emit('}');
        return;
      }
      this.body(elseToks, next, true);
    }
    this.emit('}');
    if (allowBlock) {
      this.closer(line.col);
    }
  }

  private whileStatement(toks: readonly Token[], line: Line, allowBlock: boolean): void {
    const run = findWord(toks, 'executa');
    if (run < 0) {
      throw new PseudocodeError(line.no, 'după «cât timp» lipsește «execută»');
    }
    this.emit(`while (${this.condition(toks.slice(2, run), line)}) { __tick();`);
    this.body(toks.slice(run + 1), line, allowBlock);
    this.emit('}');
    if (allowBlock) {
      this.closer(line.col);
    }
  }

  private forStatement(toks: readonly Token[], line: Line, allowBlock: boolean): void {
    const run = findWord(toks, 'executa');
    if (run < 0) {
      throw new PseudocodeError(line.no, 'după «pentru» lipsește «execută»');
    }
    const cursor = new Cursor(toks.slice(1, run), line.no);
    const counter = cursor.lvalue();
    cursor.expectOp('ASSIGN', '←');
    const from = cursor.expression();
    cursor.expectOp(',');
    const to = cursor.expression();
    const step = cursor.takeOp(',') ? cursor.expression() : '1';
    cursor.end();
    const n = (this.loops += 1);
    this.emit(
      `{ __line = ${line.no}; const __b${n} = ${to}, __s${n} = ${step};` +
        ` if (__s${n} === 0) throw new Error('pasul lui «pentru» nu poate fi 0');` +
        ` for (${counter.set(from)} __s${n} > 0 ? ${counter.get} <= __b${n} : ${counter.get} >= __b${n};` +
        ` ${counter.set(`${counter.get} + __s${n}`).slice(0, -1)}) { __tick();`,
    );
    this.body(toks.slice(run + 1), line, allowBlock);
    this.emit('} }');
    if (allowBlock) {
      this.closer(line.col);
    }
  }

  private repeatStatement(toks: readonly Token[], line: Line): void {
    this.emit('do { __tick();');
    const rest = toks.slice(1);
    const until = rest.findIndex((_, i) => isUntil(rest.slice(i)));
    if (until >= 0) {
      this.inline(rest.slice(0, until), line);
      this.emit(`} while (!${this.condition(rest.slice(until + 2), line)});`);
      return;
    }
    this.body(rest, line, true);
    const next = this.next();
    if (!next || !isUntil(next.toks)) {
      throw new PseudocodeError(
        next?.no ?? line.no,
        `«repetă» de pe linia ${line.no} nu are «până când»`,
      );
    }
    this.index += 1;
    this.emit(`} while (!${this.condition(next.toks.slice(2), next)});`);
  }

  private doWhileStatement(toks: readonly Token[], line: Line): void {
    this.emit('do { __tick();');
    this.body(toks.slice(1), line, true);
    const next = this.next();
    if (!next || !isWhileCloser(next.toks)) {
      throw new PseudocodeError(
        next?.no ?? line.no,
        `«execută» de pe linia ${line.no} nu are «cât timp» la sfârșit`,
      );
    }
    this.index += 1;
    this.emit(`} while (${this.condition(next.toks.slice(2), next)});`);
  }
}

/** Most loop turns one run may take, so a loop that never ends reports itself. */
const MAX_STEPS = 50_000_000;

const runtime = (maxSteps: number): string => `
  let __out = '';
  let __line = 0;
  let __steps = 0;
  const __tokens = String(__input).split(/\\s+/).filter(Boolean);
  let __next = 0;
  const V = Object.create(null);
  const __g = (name) => {
    const value = V[name];
    if (value === undefined) throw new Error('variabila «' + name + '» nu are încă nicio valoare');
    if (typeof value === 'object') throw new Error('«' + name + '» este un tablou: scrie ' + name + '[i]');
    return value;
  };
  const __arr = (name) => {
    if (V[name] === undefined) V[name] = Object.create(null);
    if (typeof V[name] !== 'object') throw new Error('«' + name + '» nu este un tablou');
    return V[name];
  };
  const __ix = (index) => {
    if (!Number.isInteger(index)) throw new Error('poziția dintr-un tablou trebuie să fie un număr întreg');
    return index;
  };
  const __ga = (name, index) => {
    const value = __arr(name)[__ix(index)];
    if (value === undefined) throw new Error(name + '[' + index + '] nu are încă nicio valoare');
    return value;
  };
  const __rd = () => {
    if (__next >= __tokens.length) throw new Error('nu mai sunt date de intrare de citit');
    const text = __tokens[__next++];
    const number = Number(text);
    return Number.isNaN(number) ? text : number;
  };
  const __fmt = (value) =>
    typeof value === 'number' && !Number.isInteger(value) ? String(parseFloat(value.toFixed(10))) : String(value);
  const __w = (value) => { __out += __fmt(value); };
  const __div = (a, b) => { if (b === 0) throw new Error('împărțire la 0'); return a / b; };
  const __mod = (a, b) => { if (b === 0) throw new Error('rest la împărțirea cu 0'); return a % b; };
  const __tick = () => {
    if (++__steps > ${maxSteps}) throw new Error('programul nu se mai oprește: o structură repetitivă se reia la nesfârșit');
  };`;

export type CompiledPseudocode =
  { readonly ok: true; readonly fn: string } | { readonly ok: false; readonly error: string };

/**
 * Translates pseudocode to the source of a JavaScript function that takes the
 * input as text and returns `{ out, err }`: what was written, and the error
 * that stopped the run, if any.
 */
export function compilePseudocode(source: string, maxSteps = MAX_STEPS): CompiledPseudocode {
  let body: string;
  try {
    body = new Translator(splitLines(source)).translate();
  } catch (error) {
    if (error instanceof PseudocodeError) {
      return { ok: false, error: `Linia ${error.line}: ${error.message}` };
    }
    throw error;
  }
  const fn = `function __pseudocod(__input) {${runtime(maxSteps)}
  try {
${body}
  } catch (__e) {
    const reason = __e instanceof RangeError ? 'prea multe calcule sau valori prea mari' : __e.message;
    return { out: __out, err: 'Linia ' + __line + ': ' + reason };
  }
  return { out: __out, err: null };
}`;
  return { ok: true, fn };
}

/** First line of every translation, so a program is never translated twice. */
export const TRANSLATED_MARK = '// Tradus automat din pseudocod.';

/** A Node.js program that runs the pseudocode on its standard input. */
export function pseudocodeToJavaScript(source: string): string {
  const compiled = compilePseudocode(source);
  if (!compiled.ok) {
    return `${TRANSLATED_MARK}
process.stderr.write(${JSON.stringify(`Eroare în pseudocod. ${compiled.error}\n`)});
process.exitCode = 1;
`;
  }
  return `${TRANSLATED_MARK}
${compiled.fn}
let __stdin = '';
try { __stdin = require('fs').readFileSync(0, 'utf8'); } catch {}
const __result = __pseudocod(__stdin);
process.stdout.write(__result.out);
if (__result.err) {
  process.stderr.write('Eroare la rulare. ' + __result.err + '\\n');
  process.exitCode = 1;
}
`;
}

/** Runs pseudocode here, without a sandbox: for tests and quick checks. */
export function runPseudocode(
  source: string,
  input = '',
  maxSteps = MAX_STEPS,
): { out: string; err: string | null } {
  const compiled = compilePseudocode(source, maxSteps);
  if (!compiled.ok) {
    return { out: '', err: compiled.error };
  }
  const run = new Function(`return ${compiled.fn}`)() as (input: string) => {
    out: string;
    err: string | null;
  };
  return run(input);
}

/**
 * What actually runs: pseudocode goes to the sandbox as the JavaScript it
 * becomes, under the language `javascript`, so a server that does not know
 * pseudocode yet still runs it. A request already translated is left alone.
 */
export function runnableProgram<T extends { readonly language: string; readonly code: string }>(
  request: T,
): T {
  if (request.language !== 'pseudocode' || request.code.startsWith(TRANSLATED_MARK)) {
    return request;
  }
  return { ...request, language: 'javascript', code: pseudocodeToJavaScript(request.code) };
}

/**
 * The language to show on a run. A pseudocode run reaches the room as
 * JavaScript, and the room's editor, which everyone shares, says what it was.
 */
export function shownRunLanguage<L extends string>(ran: L, editor: L | undefined): L {
  return ran === 'javascript' && editor === 'pseudocode' ? editor : ran;
}
