import { describe, expect, it } from 'vitest';
import type { BoardItem, Stroke } from '../signaling/events';
import {
  applyBoardMove,
  BOARD_ASPECT,
  boxFromPoints,
  fitBoard,
  imageBox,
  movedBox,
  normalizeBoardItem,
  normalizeBoardMove,
  resizedBox,
  strokesNear,
  textBox,
  upsertById,
} from './boardItems';

const note: BoardItem = {
  id: 'note-1',
  peerId: 'ada',
  kind: 'note',
  x: 0.1,
  y: 0.1,
  w: 0.2,
  h: 0.2,
  color: '#fde68a',
  text: 'hello',
  fontSize: 18,
  strokeWidth: 3,
  flipX: false,
  flipY: false,
};

describe('board page', () => {
  it('fits a 16:9 page inside a tall area and centres it', () => {
    const page = fitBoard({ width: 800, height: 900 });

    expect(page.width).toBe(800);
    expect(page.height).toBeCloseTo(450);
    expect(page.top).toBeCloseTo(225);
    expect(page.left).toBe(0);
  });

  it('fits the page by height in a wide area', () => {
    const page = fitBoard({ width: 2000, height: 450 });

    expect(page.height).toBe(450);
    expect(page.width).toBeCloseTo(450 * BOARD_ASPECT);
    expect(page.left).toBeGreaterThan(0);
  });
});

describe('board items', () => {
  it('keeps what the author typed and stamps the sender', () => {
    expect(normalizeBoardItem({ ...note, peerId: 'someone-else' }, 'linus')).toEqual({
      ...note,
      peerId: 'linus',
    });
  });

  it('rejects an unknown kind and a missing id', () => {
    expect(normalizeBoardItem({ ...note, kind: 'star' }, 'ada')).toBeNull();
    expect(normalizeBoardItem({ ...note, id: '' }, 'ada')).toBeNull();
    expect(normalizeBoardItem(null, 'ada')).toBeNull();
  });

  it('pulls an item back onto the board and bounds its text and colour', () => {
    const item = normalizeBoardItem(
      { ...note, x: 4, y: -3, color: 'javascript:1', text: 'x'.repeat(9000), fontSize: 9000 },
      'ada',
    );

    expect(item?.x).toBeCloseTo(0.8);
    expect(item?.y).toBe(0);
    expect(item?.color).toBe('#fde68a');
    expect(item?.text).toHaveLength(6000);
    expect(item?.fontSize).toBe(160);
  });

  it('remembers which way a line was drawn', () => {
    expect(boxFromPoints(0.6, 0.2, 0.2, 0.5)).toMatchObject({
      x: 0.2,
      y: 0.2,
      flipX: true,
      flipY: false,
    });
  });

  it('replaces an item with the same id and appends a new one', () => {
    const edited = { ...note, text: 'edited' };
    const other = { ...note, id: 'note-2' };

    expect(upsertById([note], edited)).toEqual([edited]);
    expect(upsertById([note], other)).toEqual([note, other]);
  });
});

describe('moving and resizing', () => {
  it('accepts a move for a file or an item only', () => {
    expect(normalizeBoardMove({ id: 'a', kind: 'item', x: 0.5, y: 0.5, w: 0.2, h: 0.2 })).toEqual({
      id: 'a',
      kind: 'item',
      x: 0.5,
      y: 0.5,
      w: 0.2,
      h: 0.2,
    });
    expect(normalizeBoardMove({ id: 'a', kind: 'stroke', x: 0, y: 0, w: 1, h: 1 })).toBeNull();
  });

  it('moves only the entry that was dragged', () => {
    const other = { ...note, id: 'note-2' };
    const moved = applyBoardMove([note, other], {
      id: 'note-2',
      kind: 'item',
      x: 0.5,
      y: 0.6,
      w: 0.3,
      h: 0.1,
    });

    expect(moved[0]).toBe(note);
    expect(moved[1]).toMatchObject({ x: 0.5, y: 0.6, w: 0.3, h: 0.1, text: 'hello' });
  });

  it('stops a dragged entry at the edge of the board', () => {
    expect(movedBox(note, 5, -5)).toMatchObject({ x: 0.8, y: 0 });
  });

  it('keeps an image in proportion while it is resized', () => {
    const box = resizedBox({ x: 0.1, y: 0.1, w: 0.2, h: 0.1 }, 0.2, 0, 0.05, 0.05, true);

    expect(box.w).toBeCloseTo(0.4);
    expect(box.h).toBeCloseTo(0.2);
  });

  it('never shrinks an entry below its minimum', () => {
    expect(resizedBox(note, -1, -1, 0.06, 0.03)).toMatchObject({ w: 0.06, h: 0.03 });
  });
});

describe('eraser', () => {
  const strokes: Stroke[] = [
    { id: 'near', peerId: 'ada', color: '#000', width: 3, points: [0.1, 0.1, 0.5, 0.1] },
    { id: 'far', peerId: 'ada', color: '#000', width: 3, points: [0.1, 0.9, 0.5, 0.9] },
    { id: 'dot', peerId: 'ada', color: '#000', width: 3, points: [0.3, 0.12] },
  ];

  it('finds the strokes under the eraser, including a single dot', () => {
    expect(strokesNear(strokes, 0.3, 0.11, { width: 1000, height: 500 }, 10)).toEqual([
      'near',
      'dot',
    ]);
  });

  it('leaves everything alone on empty paper', () => {
    expect(strokesNear(strokes, 0.8, 0.5, { width: 1000, height: 500 }, 10)).toEqual([]);
  });
});

describe('pasted content', () => {
  it('gives a pasted image its own proportions', () => {
    const box = imageBox(1000, 500, { x: 0.5, y: 0.5 });

    expect(box.w).toBeCloseTo(0.32);
    expect(box.h).toBeCloseTo(0.32 * 0.5 * BOARD_ASPECT);
    expect(box.x).toBeCloseTo(0.5 - 0.16);
  });

  it('keeps a tall screenshot on the board', () => {
    const box = imageBox(400, 2000, { x: 0.5, y: 0.5 });

    expect(box.h).toBeCloseTo(0.7);
    expect(box.y + box.h).toBeLessThanOrEqual(1);
  });

  it('gives a pasted document a wider box and smaller type than a word', () => {
    const word = textBox('hello', { x: 0.5, y: 0.5 });
    const page = textBox('a fairly long line of pasted text\n'.repeat(30), { x: 0.5, y: 0.5 });

    expect(page.w).toBeGreaterThan(word.w);
    expect(page.fontSize).toBeLessThan(word.fontSize);
    expect(page.y + page.h).toBeLessThanOrEqual(1);
  });
});
