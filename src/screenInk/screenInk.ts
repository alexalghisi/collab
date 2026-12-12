/**
 * Ink drawn over someone's shared screen. Points are normalised to the shared video
 * (0..1 on both axes), so every participant sees the marks in the same place whatever
 * the size of their tile.
 */
export interface ScreenInk {
  readonly id: string;
  /** Who drew it; always set by whoever relays the stroke, never trusted from the client. */
  readonly peerId: string;
  /** Whose shared screen the stroke belongs to. */
  readonly targetPeerId: string;
  readonly color: string;
  readonly width: number;
  /** Flat x,y pairs in 0..1. */
  readonly points: readonly number[];
}

export type ScreenInkDraft = Omit<ScreenInk, 'peerId'>;
export type ScreenInkState = ReadonlyMap<string, readonly ScreenInk[]>;

export const MAX_INK_POINTS = 2000;
export const MAX_INKS_PER_SCREEN = 400;
export const INK_COLORS = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#ffffff'] as const;

const ID = /^[\w-]{1,64}$/;
const COLOR = /^#[0-9a-f]{6}$/i;

const unit = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;

/** Validates a stroke from the network; returns null for anything malformed. */
export function normalizeScreenInk(input: unknown, peerId: string): ScreenInk | null {
  if (typeof input !== 'object' || input === null) {
    return null;
  }
  const d = input as Partial<Record<keyof ScreenInk, unknown>>;
  if (typeof d.id !== 'string' || !ID.test(d.id)) {
    return null;
  }
  if (typeof d.targetPeerId !== 'string' || d.targetPeerId === '' || d.targetPeerId.length > 128) {
    return null;
  }
  if (typeof d.color !== 'string' || !COLOR.test(d.color)) {
    return null;
  }
  if (!Array.isArray(d.points) || d.points.length < 2) {
    return null;
  }
  const pairs = Math.min(Math.floor(d.points.length / 2), MAX_INK_POINTS);
  const points = d.points.slice(0, pairs * 2).map(unit);
  const width = typeof d.width === 'number' && Number.isFinite(d.width) ? d.width : 4;
  return {
    id: d.id,
    peerId,
    targetPeerId: d.targetPeerId,
    color: d.color,
    width: Math.min(16, Math.max(1, width)),
    points,
  };
}

export function inksFor(state: ScreenInkState, targetPeerId: string): readonly ScreenInk[] {
  return state.get(targetPeerId) ?? [];
}

export function addInk(state: ScreenInkState, ink: ScreenInk): ScreenInkState {
  const current = state.get(ink.targetPeerId) ?? [];
  if (current.some((i) => i.id === ink.id)) {
    return state;
  }
  const next = new Map(state);
  next.set(ink.targetPeerId, [...current, ink].slice(-MAX_INKS_PER_SCREEN));
  return next;
}

export function clearInk(state: ScreenInkState, targetPeerId: string): ScreenInkState {
  if (!state.has(targetPeerId)) {
    return state;
  }
  const next = new Map(state);
  next.delete(targetPeerId);
  return next;
}

/** Forgets the ink of screens that are no longer shared. */
export function pruneInk(state: ScreenInkState, sharing: ReadonlySet<string>): ScreenInkState {
  let next: Map<string, readonly ScreenInk[]> | null = null;
  for (const target of state.keys()) {
    if (!sharing.has(target)) {
      next ??= new Map(state);
      next.delete(target);
    }
  }
  return next ?? state;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Where a `object-fit: contain` video actually paints inside its box. */
export function containRect(boxW: number, boxH: number, videoW: number, videoH: number): Rect {
  if (videoW <= 0 || videoH <= 0 || boxW <= 0 || boxH <= 0) {
    return { x: 0, y: 0, width: Math.max(0, boxW), height: Math.max(0, boxH) };
  }
  const scale = Math.min(boxW / videoW, boxH / videoH);
  const width = videoW * scale;
  const height = videoH * scale;
  return { x: (boxW - width) / 2, y: (boxH - height) / 2, width, height };
}

/** A point in the box, as 0..1 coordinates of the painted video. */
export function toUnit(rect: Rect, x: number, y: number): [number, number] {
  return [
    unit(rect.width > 0 ? (x - rect.x) / rect.width : 0),
    unit(rect.height > 0 ? (y - rect.y) / rect.height : 0),
  ];
}
