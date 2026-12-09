import { parseStatement, type StatementBlock } from './markdown';

export interface DrawingBar {
  readonly value: number;
  readonly position: number;
}

const MAX_BARS = 40;

/**
 * The bar drawing collaborare.ro shows under an example ("Desen"): one bar per
 * value when the input is a count followed by that many integers.
 */
export function exampleBars(input: string): DrawingBar[] {
  const lines = input
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length !== 2) {
    return [];
  }
  const count = Number(lines[0]);
  const values = (lines[1] ?? '').split(/\s+/).map(Number);
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_BARS ||
    values.length !== count ||
    values.some((value) => !Number.isFinite(value))
  ) {
    return [];
  }
  return values.map((value, index) => ({ value, position: index + 1 }));
}

/**
 * An example explanation as collaborare.ro shows it: each step on its own line
 * without the "1." numbering, and fenced blocks as code boxes.
 */
export function explanationBlocks(explanation: string): StatementBlock[] {
  const lines = explanation.replace(/\r\n/g, '\n').split('\n');
  let fenced = false;
  const prepared = lines.flatMap((line) => {
    if (/^\s*```/.test(line)) {
      fenced = !fenced;
      return [line];
    }
    if (fenced) {
      return [line];
    }
    const step = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    return step ? [step[1] ?? '', ''] : [line];
  });
  return parseStatement(prepared.join('\n'));
}
