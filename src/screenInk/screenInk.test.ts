import { describe, expect, it } from 'vitest';
import {
  MAX_INK_POINTS,
  MAX_INKS_PER_SCREEN,
  addInk,
  clearInk,
  containRect,
  eraseInk,
  normalizeInkErase,
  strokesNear,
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
    expect(normalizeScreenInk(draft, 'viewer')).toEqual({
      ...draft,
      peerId: 'viewer',
      strokeId: 'a',
    });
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
    strokeId: id,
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

describe('eraser', () => {
  const piece = (id: string, strokeId: string, points: number[]) =>
    normalizeScreenInk({ ...draft, id, strokeId, points }, 'v')!;

  it('keeps the stroke id a piece belongs to, defaulting to its own id', () => {
    expect(piece('p1', 'line', [0, 0, 1, 1]).strokeId).toBe('line');
    expect(normalizeScreenInk({ ...draft, strokeId: 'bad id!' }, 'v')?.strokeId).toBe('a');
  });

  it('removes every piece of an erased stroke and nothing else', () => {
    let s: ScreenInkState = new Map();
    s = addInk(s, piece('p1', 'line', [0, 0, 0.5, 0.5]));
    s = addInk(s, piece('p2', 'line', [0.5, 0.5, 1, 1]));
    s = addInk(s, piece('p3', 'other', [0, 1, 1, 0]));
    const after = eraseInk(s, 'sharer', ['line']);
    expect(inksFor(after, 'sharer').map((i) => i.id)).toEqual(['p3']);
    expect(inksFor(eraseInk(after, 'sharer', ['other']), 'sharer')).toEqual([]);
    expect(eraseInk(s, 'sharer', ['missing'])).toBe(s);
  });

  it('finds the strokes under the pointer, in painted pixels', () => {
    const rect = { x: 0, y: 0, width: 100, height: 100 };
    const inks = [
      piece('h', 'horizontal', [0.1, 0.5, 0.9, 0.5]),
      piece('v', 'vertical', [0.2, 0.1, 0.2, 0.9]),
    ];
    expect(strokesNear(inks, rect, 50, 52, 3)).toEqual(['horizontal']);
    expect(strokesNear(inks, rect, 20, 50, 3).sort()).toEqual(['horizontal', 'vertical']);
    expect(strokesNear(inks, rect, 60, 80, 3)).toEqual([]);
  });

  it('validates erase requests from the network', () => {
    expect(normalizeInkErase({ targetPeerId: 's', strokeIds: ['a', 'b c', 5] })).toEqual({
      targetPeerId: 's',
      strokeIds: ['a'],
    });
    for (const bad of [
      null,
      {},
      { targetPeerId: '', strokeIds: ['a'] },
      { targetPeerId: 's', strokeIds: [] },
    ]) {
      expect(normalizeInkErase(bad)).toBeNull();
    }
  });
});

describe('text and pictures on a shared screen', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgo=';
  const base = { id: 'n1', strokeId: 'note', targetPeerId: 'p1', color: '#ff3b30', width: 3 };
  const text = (id: string, x: number, value = 'hello') =>
    normalizeScreenInk(
      { ...base, id, points: [x, 0.2], note: { kind: 'text', text: value, scale: 0.04 } },
      'v',
    )!;

  it('keeps a text and a picture with one anchor point and a sane size', () => {
    expect(text('a', 0.1).note).toEqual({ kind: 'text', text: 'hello', scale: 0.04 });
    const picture = normalizeScreenInk(
      { ...base, points: [0.1, 0.2, 0.9, 0.9], note: { kind: 'image', src: PNG, scale: 99 } },
      'v',
    );
    expect(picture?.points).toEqual([0.1, 0.2]);
    expect(picture?.note).toEqual({ kind: 'image', src: PNG, scale: 1 });
  });

  it.each([
    { kind: 'image', src: 'https://evil.test/track.png', scale: 0.2 },
    { kind: 'image', src: 'data:image/svg+xml;base64,PHN2Zz4=', scale: 0.2 },
    { kind: 'image', src: `data:image/png;base64,${'A'.repeat(700_001)}`, scale: 0.2 },
    { kind: 'text', text: '   ', scale: 0.2 },
    { kind: 'script', text: 'x', scale: 0.2 },
  ])('refuses an unsafe or empty note %#', (note) => {
    expect(normalizeScreenInk({ ...base, points: [0.1, 0.2], note }, 'v')).toBeNull();
  });

  it('replaces a note that moved instead of adding a second one, and erases it whole', () => {
    let s = addInk(new Map(), text('a', 0.1));
    s = addInk(s, text('b', 0.6, 'edited'));
    expect(inksFor(s, 'p1')).toHaveLength(1);
    expect(inksFor(s, 'p1')[0]?.points[0]).toBe(0.6);
    expect(inksFor(eraseInk(s, 'p1', ['note']), 'p1')).toEqual([]);
  });
});
