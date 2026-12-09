import type { BoardItem, BoardItemKind, BoardMove, Stroke } from '../signaling/events';

export const BOARD_ASPECT = 16 / 9;
export const BOARD_UNITS = 1000;
export const MAX_BOARD_ITEMS = 400;
export const MAX_BOARD_TEXT = 6000;
export const MIN_BOARD_SPAN = 0.004;
export const MIN_FONT_SIZE = 8;
export const MAX_FONT_SIZE = 160;

export const BOARD_ITEM_KINDS: readonly BoardItemKind[] = [
  'text',
  'note',
  'rect',
  'ellipse',
  'line',
  'arrow',
];

export const NOTE_COLORS = ['#fde68a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#fed7aa', '#e9d5ff'];

export interface BoardBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface BoardSize {
  readonly width: number;
  readonly height: number;
}

export interface BoardPage extends BoardSize {
  readonly left: number;
  readonly top: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function isBoardItemKind(value: unknown): value is BoardItemKind {
  return BOARD_ITEM_KINDS.includes(value as BoardItemKind);
}

export function isTextKind(kind: BoardItemKind): boolean {
  return kind === 'text' || kind === 'note';
}

export function fitBoard(container: BoardSize): BoardPage {
  const width = Math.max(1, container.width);
  const height = Math.max(1, container.height);
  const pageWidth = Math.min(width, height * BOARD_ASPECT);
  const pageHeight = pageWidth / BOARD_ASPECT;
  return {
    width: pageWidth,
    height: pageHeight,
    left: (width - pageWidth) / 2,
    top: (height - pageHeight) / 2,
  };
}

export function clampBox(box: BoardBox, minW = MIN_BOARD_SPAN, minH = MIN_BOARD_SPAN): BoardBox {
  const w = clamp(finite(box.w, 0.2), minW, 1);
  const h = clamp(finite(box.h, 0.2), minH, 1);
  return {
    x: clamp(finite(box.x, 0), 0, 1 - w),
    y: clamp(finite(box.y, 0), 0, 1 - h),
    w,
    h,
  };
}

export function boxFromPoints(ax: number, ay: number, bx: number, by: number) {
  const box = clampBox({
    x: Math.min(ax, bx),
    y: Math.min(ay, by),
    w: Math.abs(bx - ax),
    h: Math.abs(by - ay),
  });
  return { ...box, flipX: bx < ax, flipY: by < ay };
}

function safeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback;
}

export function normalizeBoardItem(input: unknown, peerId: string): BoardItem | null {
  if (typeof input !== 'object' || input === null) {
    return null;
  }
  const draft = input as Partial<BoardItem>;
  if (typeof draft.id !== 'string' || draft.id === '' || draft.id.length > 80) {
    return null;
  }
  if (!isBoardItemKind(draft.kind)) {
    return null;
  }
  const textual = isTextKind(draft.kind);
  const box = clampBox(
    {
      x: finite(draft.x, 0.1),
      y: finite(draft.y, 0.1),
      w: finite(draft.w, 0.2),
      h: finite(draft.h, 0.1),
    },
    textual ? 0.04 : MIN_BOARD_SPAN,
    textual ? 0.03 : MIN_BOARD_SPAN,
  );
  return {
    id: draft.id,
    peerId,
    kind: draft.kind,
    ...box,
    color: safeColor(draft.color, draft.kind === 'note' ? NOTE_COLORS[0] : '#111827'),
    text: typeof draft.text === 'string' ? draft.text.slice(0, MAX_BOARD_TEXT) : '',
    fontSize: clamp(finite(draft.fontSize, 22), MIN_FONT_SIZE, MAX_FONT_SIZE),
    strokeWidth: clamp(finite(draft.strokeWidth, 3), 1, 24),
    flipX: draft.flipX === true,
    flipY: draft.flipY === true,
  };
}

export function normalizeBoardMove(input: unknown): BoardMove | null {
  if (typeof input !== 'object' || input === null) {
    return null;
  }
  const draft = input as Partial<BoardMove>;
  if (typeof draft.id !== 'string' || draft.id === '') {
    return null;
  }
  if (draft.kind !== 'file' && draft.kind !== 'item') {
    return null;
  }
  const min = draft.kind === 'file' ? 0.05 : MIN_BOARD_SPAN;
  return {
    id: draft.id,
    kind: draft.kind,
    ...clampBox(
      {
        x: finite(draft.x, 0),
        y: finite(draft.y, 0),
        w: finite(draft.w, 0.2),
        h: finite(draft.h, 0.2),
      },
      min,
      min,
    ),
  };
}

export function upsertById<T extends { readonly id: string }>(list: readonly T[], entry: T): T[] {
  const index = list.findIndex((existing) => existing.id === entry.id);
  if (index === -1) {
    return [...list, entry];
  }
  const next = [...list];
  next[index] = entry;
  return next;
}

export function applyBoardMove<T extends BoardBox & { readonly id: string }>(
  list: readonly T[],
  move: BoardMove,
): T[] {
  return list.map((entry) =>
    entry.id === move.id ? { ...entry, x: move.x, y: move.y, w: move.w, h: move.h } : entry,
  );
}

export function movedBox(box: BoardBox, dx: number, dy: number): BoardBox {
  return {
    ...box,
    x: clamp(box.x + dx, 0, Math.max(0, 1 - box.w)),
    y: clamp(box.y + dy, 0, Math.max(0, 1 - box.h)),
  };
}

export function resizedBox(
  box: BoardBox,
  dx: number,
  dy: number,
  minW: number,
  minH: number,
  lockAspect = false,
): BoardBox {
  let w = clamp(box.w + dx, minW, 1 - box.x);
  let h = clamp(box.h + dy, minH, 1 - box.y);
  if (lockAspect && box.w > 0 && box.h > 0) {
    const scale = Math.max(w / box.w, h / box.h);
    const fit = Math.min(scale, (1 - box.x) / box.w, (1 - box.y) / box.h);
    w = Math.max(minW, box.w * fit);
    h = Math.max(minH, box.h * fit);
  }
  return { x: box.x, y: box.y, w, h };
}

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / length, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function strokesNear(
  strokes: readonly Stroke[],
  x: number,
  y: number,
  page: BoardSize,
  radius: number,
): string[] {
  const px = x * page.width;
  const py = y * page.height;
  const hit: string[] = [];
  for (const stroke of strokes) {
    const points = stroke.points;
    const reach = radius + stroke.width / 2;
    for (let index = 0; index < points.length; index += 2) {
      const ax = points[index] * page.width;
      const ay = points[index + 1] * page.height;
      const last = index + 3 >= points.length;
      const bx = last ? ax : points[index + 2] * page.width;
      const by = last ? ay : points[index + 3] * page.height;
      if (distanceToSegment(px, py, ax, ay, bx, by) <= reach) {
        hit.push(stroke.id);
        break;
      }
    }
  }
  return hit;
}

export function imageBox(
  pixelWidth: number,
  pixelHeight: number,
  center: { readonly x: number; readonly y: number },
  span = 0.32,
): BoardBox {
  const ratio = pixelWidth > 0 && pixelHeight > 0 ? pixelHeight / pixelWidth : 0.75;
  let w = span;
  let h = w * ratio * BOARD_ASPECT;
  if (h > 0.7) {
    w = (w * 0.7) / h;
    h = 0.7;
  }
  return clampBox({ x: center.x - w / 2, y: center.y - h / 2, w, h }, 0.05, 0.05);
}

export function textBox(text: string, center: { readonly x: number; readonly y: number }) {
  const lines = text.split('\n');
  const longest = lines.reduce((most, line) => Math.max(most, line.length), 0);
  const fontSize = text.length > 600 ? 14 : text.length > 160 ? 16 : 22;
  const w = clamp((longest * fontSize * 0.62) / BOARD_UNITS + 0.03, 0.14, 0.6);
  const wrapped = lines.reduce(
    (total, line) =>
      total + Math.max(1, Math.ceil((line.length * fontSize * 0.62) / BOARD_UNITS / (w - 0.02))),
    0,
  );
  const h = clamp(((wrapped * fontSize * 1.35) / BOARD_UNITS) * BOARD_ASPECT + 0.03, 0.06, 0.9);
  return { ...clampBox({ x: center.x - w / 2, y: center.y - h / 2, w, h }, 0.04, 0.03), fontSize };
}
