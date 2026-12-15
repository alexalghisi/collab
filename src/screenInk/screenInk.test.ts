import { describe, expect, it } from 'vitest';
import {
  MAX_INK_POINTS,
  MAX_INKS_PER_SCREEN,
  INK_COLORS,
  INK_WIDTHS,
  addInk,
  clearInk,
  eraseInk,
  inksAt,
  normalizeInkErase,
  containRect,
  toUnit,
  inksFor,
  normalizeScreenInk,
  pruneInk,
  type ScreenInkState,
} from './screenInk';

const draft = {
  id: 'a',
  targetPeerId: 'sharer',
  color: '#ff3b30',
  width: 4,
  points: [0.1, 0.2, 0.3, 0.4],
};

describe('normalizeScreenInk', () => {
  it('stamps the sender and keeps a valid stroke', () => {
    expect(normalizeScreenInk(draft, 'viewer')).toEqual({ ...draft, peerId: 'viewer' });
  });

  it('ignores a peerId the client claims and clamps points into the screen', () => {
    const ink = normalizeScreenInk(
      { ...draft, peerId: 'someone-else', points: [-1, 0.5, 2, Number.NaN] },
      'viewer',
    );
    expect(ink?.peerId).toBe('viewer');
    expect(ink?.points).toEqual([0, 0.5, 1, 0]);
  });

  it('rejects malformed strokes', () => {
    for (const bad of [
      null,
      'x',
      { ...draft, id: '' },
      { ...draft, targetPeerId: 5 },
      { ...draft, points: [0.1] },
      { ...draft, points: [] },
      { ...draft, color: 'red; background:url(x)' },
    ]) {
      expect(normalizeScreenInk(bad, 'viewer')).toBeNull();
    }
  });

  it('caps the number of points and the stroke width', () => {
    const long = Array.from({ length: MAX_INK_POINTS * 2 + 10 }, () => 0.5);
    const ink = normalizeScreenInk({ ...draft, points: long, width: 999 }, 'v');
    expect(ink?.points.length).toBe(MAX_INK_POINTS * 2);
    expect(ink?.width).toBe(16);
  });
});

describe('ink state', () => {
  const ink = (id: string, target = 'sharer', peerId = 'v') => ({
    ...draft,
    id,
    targetPeerId: target,
    peerId,
  });

  it('keeps strokes per shared screen, without duplicates', () => {
    let s: ScreenInkState = new Map();
    s = addInk(s, ink('1'));
    s = addInk(s, ink('1'));
    s = addInk(s, ink('2', 'other'));
    expect(inksFor(s, 'sharer').map((i) => i.id)).toEqual(['1']);
    expect(inksFor(s, 'other').map((i) => i.id)).toEqual(['2']);
  });

  it('drops the oldest strokes past the cap', () => {
    let s: ScreenInkState = new Map();
    for (let i = 0; i < MAX_INKS_PER_SCREEN + 5; i++) s = addInk(s, ink(String(i)));
    const list = inksFor(s, 'sharer');
    expect(list.length).toBe(MAX_INKS_PER_SCREEN);
    expect(list[0]?.id).toBe('5');
  });

  it('clears one screen and forgets screens that stopped sharing', () => {
    let s: ScreenInkState = new Map();
    s = addInk(s, ink('1'));
    s = addInk(s, ink('2', 'other'));
    expect(inksFor(clearInk(s, 'sharer'), 'sharer')).toEqual([]);
    expect(inksFor(pruneInk(s, new Set(['other'])), 'sharer')).toEqual([]);
    expect(inksFor(pruneInk(s, new Set(['other'])), 'other')).toHaveLength(1);
  });
});

describe('containRect', () => {
  it('letterboxes a wide video in a taller box', () => {
    expect(containRect(400, 400, 1600, 900)).toEqual({ x: 0, y: 87.5, width: 400, height: 225 });
  });

  it('pillarboxes a tall video and falls back to the box without video size', () => {
    expect(containRect(400, 200, 100, 100)).toEqual({ x: 100, y: 0, width: 200, height: 200 });
    expect(containRect(300, 200, 0, 0)).toEqual({ x: 0, y: 0, width: 300, height: 200 });
  });

  it('maps a pointer to normalised coordinates and back', () => {
    const rect = containRect(400, 400, 1600, 900);
    const p = toUnit(rect, 200, 87.5 + 225 / 2);
    expect(p).toEqual([0.5, 0.5]);
    expect(toUnit(rect, -50, 1000)).toEqual([0, 1]);
  });
});

describe('erasing single marks', () => {
  const a = normalizeScreenInk({ ...draft, id: 'a' }, 'viewer')!;
  const b = normalizeScreenInk({ ...draft, id: 'b', points: [0.8, 0.8, 0.9, 0.9] }, 'viewer')!;
  const state: ScreenInkState = addInk(addInk(new Map(), a), b);

  it('removes only the named strokes', () => {
    expect(inksFor(eraseInk(state, 'sharer', ['a']), 'sharer')).toEqual([b]);
  });

  it('forgets the screen once its last stroke is erased', () => {
    expect(eraseInk(state, 'sharer', ['a', 'b']).has('sharer')).toBe(false);
  });

  it('keeps the same state when nothing matches', () => {
    expect(eraseInk(state, 'sharer', ['zzz'])).toBe(state);
    expect(eraseInk(state, 'other', ['a'])).toBe(state);
  });

  it('validates erase requests from the network', () => {
    expect(normalizeInkErase({ targetPeerId: 's', ids: ['a', 'a', 'b', 7, 'bad id!'] })).toEqual({
      targetPeerId: 's',
      ids: ['a', 'b'],
    });
    for (const bad of [
      null,
      {},
      { targetPeerId: '', ids: ['a'] },
      { targetPeerId: 's', ids: [] },
    ]) {
      expect(normalizeInkErase(bad)).toBeNull();
    }
  });

  it('finds the strokes under the eraser, in screen pixels', () => {
    const rect = { x: 0, y: 0, width: 1000, height: 500 };
    // Stroke a runs from (100,100) to (300,200).
    expect(inksAt(rect, [a, b], 200, 150, 10)).toEqual(['a']);
    expect(inksAt(rect, [a, b], 850, 425, 10)).toEqual(['b']);
    expect(inksAt(rect, [a, b], 600, 100, 10)).toEqual([]);
  });
});

describe('toolbar palette', () => {
  it('offers distinct valid colours and pen sizes', () => {
    expect(new Set(INK_COLORS).size).toBe(INK_COLORS.length);
    expect(INK_COLORS.length).toBeGreaterThanOrEqual(8);
    for (const colour of INK_COLORS) {
      expect(normalizeScreenInk({ ...draft, color: colour }, 'v')?.color).toBe(colour);
    }
    for (const size of INK_WIDTHS) {
      expect(normalizeScreenInk({ ...draft, width: size }, 'v')?.width).toBe(size);
    }
  });
});
