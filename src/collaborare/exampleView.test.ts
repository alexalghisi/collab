import { describe, expect, it } from 'vitest';
import { exampleBars, explanationBlocks } from './exampleView';

describe('exampleBars', () => {
  it('draws one bar per value of a counted array', () => {
    expect(exampleBars('4\n5 2 -1 7\n')).toEqual([
      { value: 5, position: 1 },
      { value: 2, position: 2 },
      { value: -1, position: 3 },
      { value: 7, position: 4 },
    ]);
    expect(exampleBars('1\n1')).toEqual([{ value: 1, position: 1 }]);
  });

  it('draws nothing for other input shapes', () => {
    expect(exampleBars('3\n1 2')).toEqual([]);
    expect(exampleBars('abc')).toEqual([]);
    expect(exampleBars('2 3\n1 2\n3 4')).toEqual([]);
  });
});

describe('explanationBlocks', () => {
  it('drops step numbers and renders the fenced result as code', () => {
    const blocks = explanationBlocks(
      '1. Citim datele.\n2. Adună valorile.\n3. Obținem:\n\n```text\n-5\n```',
    );
    expect(blocks).toEqual([
      { kind: 'paragraph', spans: [{ kind: 'text', text: 'Citim datele.' }] },
      { kind: 'paragraph', spans: [{ kind: 'text', text: 'Adună valorile.' }] },
      { kind: 'paragraph', spans: [{ kind: 'text', text: 'Obținem:' }] },
      { kind: 'code', text: '-5' },
    ]);
  });
});
