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
  /**
   * The pen stroke this piece belongs to. Long strokes travel in pieces, and the
   * eraser removes the whole stroke at once. Defaults to `id`.
   */
  readonly strokeId: string;
  readonly color: string;
  readonly width: number;
  /** Flat x,y pairs in 0..1. For a note, the single pair is its top-left corner. */
  readonly points: readonly number[];
  /** Set when this is a pasted text or picture instead of a pen line. */
  readonly note?: ScreenNote;
}

/** Text or a picture placed over a shared screen. Resent whole when it moves or changes. */
export type ScreenNote =
  | {
      readonly kind: 'text';
      readonly text: string;
      /** Font size, as a share of the shared video's height. */
      readonly scale: number;
    }
  | {
      readonly kind: 'image';
      /** A raster `data:` URL; nothing is ever fetched from another host. */
      readonly src: string;
      /** Width, as a share of the shared video's width. */
      readonly scale: number;
    };

export type ScreenInkDraft = Omit<ScreenInk, 'peerId' | 'strokeId'> & {
  readonly strokeId?: string;
};
export type ScreenInkState = ReadonlyMap<string, readonly ScreenInk[]>;

export const MAX_INK_POINTS = 2000;
export const MAX_INKS_PER_SCREEN = 400;
export const INK_COLORS = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#ffffff'] as const;
/** Thin, medium and thick pens. */
export const INK_WIDTHS = [3, 6, 12] as const;
export const MAX_ERASE_IDS = 400;
export const MAX_NOTE_TEXT = 4000;
/** Keeps one picture under the signaling server's 1 MB message limit. */
export const MAX_NOTE_IMAGE = 700_000;
export const MIN_NOTE_SCALE = { text: 0.012, image: 0.04 } as const;
export const MAX_NOTE_SCALE = { text: 0.2, image: 1 } as const;

const ID = /^[\w-]{1,64}$/;
const COLOR = /^#[0-9a-f]{6}$/i;

const unit = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;

const RASTER = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/;

export function clampNoteScale(kind: ScreenNote['kind'], scale: unknown): number {
  const wanted = typeof scale === 'number' && Number.isFinite(scale) ? scale : 0;
  return Math.min(MAX_NOTE_SCALE[kind], Math.max(MIN_NOTE_SCALE[kind], wanted));
}

/** Validates a pasted text or picture; returns null for anything malformed. */
export function normalizeScreenNote(input: unknown): ScreenNote | null {
  if (typeof input !== 'object' || input === null) {
    return null;
  }
  const { kind, text, src, scale } = input as Record<string, unknown>;
  if (kind === 'text' && typeof text === 'string' && text.trim() !== '') {
    return { kind, text: text.slice(0, MAX_NOTE_TEXT), scale: clampNoteScale(kind, scale) };
  }
  if (
    kind === 'image' &&
    typeof src === 'string' &&
    src.length <= MAX_NOTE_IMAGE &&
    RASTER.test(src)
  ) {
    return { kind, src, scale: clampNoteScale(kind, scale) };
  }
  return null;
}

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
  const note = d.note === undefined ? undefined : normalizeScreenNote(d.note);
  if (note === null) {
    return null;
  }
  const pairs = note ? 1 : Math.min(Math.floor(d.points.length / 2), MAX_INK_POINTS);
  const points = d.points.slice(0, pairs * 2).map(unit);
  const width = typeof d.width === 'number' && Number.isFinite(d.width) ? d.width : 4;
  return {
    id: d.id,
    peerId,
    targetPeerId: d.targetPeerId,
    strokeId: typeof d.strokeId === 'string' && ID.test(d.strokeId) ? d.strokeId : d.id,
    color: d.color,
    width: Math.min(16, Math.max(1, width)),
    points,
    ...(note ? { note } : {}),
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
  // A note that moved or changed replaces its earlier self, keeping its place in the pile.
  if (ink.note && current.some((i) => i.note && i.strokeId === ink.strokeId)) {
    next.set(
      ink.targetPeerId,
      current.map((i) => (i.note && i.strokeId === ink.strokeId ? ink : i)),
    );
    return next;
  }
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

export interface ScreenInkErase {
  readonly targetPeerId: string;
  readonly strokeIds: readonly string[];
}

/** Validates an eraser request from the network; returns null for anything malformed. */
export function normalizeInkErase(input: unknown): ScreenInkErase | null {
  if (typeof input !== 'object' || input === null) {
    return null;
  }
  const d = input as Partial<Record<keyof ScreenInkErase, unknown>>;
  if (typeof d.targetPeerId !== 'string' || d.targetPeerId === '' || d.targetPeerId.length > 128) {
    return null;
  }
  if (!Array.isArray(d.strokeIds)) {
    return null;
  }
  const strokeIds = d.strokeIds
    .filter((id): id is string => typeof id === 'string' && ID.test(id))
    .slice(0, MAX_ERASE_IDS);
  return strokeIds.length > 0 ? { targetPeerId: d.targetPeerId, strokeIds } : null;
}

/** Removes whole strokes from one shared screen. */
export function eraseInk(
  state: ScreenInkState,
  targetPeerId: string,
  strokeIds: readonly string[],
): ScreenInkState {
  const current = state.get(targetPeerId);
  if (!current) {
    return state;
  }
  const gone = new Set(strokeIds);
  const kept = current.filter((ink) => !gone.has(ink.strokeId));
  if (kept.length === current.length) {
    return state;
  }
  const next = new Map(state);
  if (kept.length === 0) {
    next.delete(targetPeerId);
  } else {
    next.set(targetPeerId, kept);
  }
  return next;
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
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * The strokes passing within `radius` pixels of a point in the box, for the eraser.
 * Works in the painted video's pixels so the reach is the same on both axes.
 */
export function strokesNear(
  inks: readonly ScreenInk[],
  rect: Rect,
  x: number,
  y: number,
  radius: number,
): string[] {
  const hits = new Set<string>();
  for (const ink of inks) {
    // Notes are boxes, not lines: the eraser takes them by touching the box itself.
    if (ink.note || hits.has(ink.strokeId)) {
      continue;
    }
    const reach = radius + ink.width / 2;
    const p = ink.points;
    for (let i = 0; i + 1 < p.length; i += 2) {
      const ax = rect.x + (p[i] ?? 0) * rect.width;
      const ay = rect.y + (p[i + 1] ?? 0) * rect.height;
      const bx = i + 3 < p.length ? rect.x + (p[i + 2] ?? 0) * rect.width : ax;
      const by = i + 3 < p.length ? rect.y + (p[i + 3] ?? 0) * rect.height : ay;
      if (distanceToSegment(x, y, ax, ay, bx, by) <= reach) {
        hits.add(ink.strokeId);
        break;
      }
    }
  }
  return [...hits];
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
