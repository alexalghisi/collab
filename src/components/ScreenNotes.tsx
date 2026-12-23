import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { clampNoteScale, type Rect, type ScreenInk, type ScreenNote } from '../screenInk/screenInk';

export type NoteMode = 'idle' | 'move' | 'erase';

export interface ScreenNotesProps {
  /** Where the shared video paints, in this layer's pixels. */
  rect: Rect;
  inks: readonly ScreenInk[];
  mode: NoteMode;
  onChange: (note: ScreenInk, change: { points: number[]; note: ScreenNote }) => void;
  onEdit: (note: ScreenInk) => void;
  onErase: (strokeIds: string[]) => void;
}

interface Drag {
  readonly strokeId: string;
  readonly resizing: boolean;
  readonly fromX: number;
  readonly fromY: number;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly width: number;
}

interface Placement {
  readonly strokeId: string;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

const handle: CSSProperties = {
  position: 'absolute',
  right: -9,
  bottom: -9,
  width: 18,
  height: 18,
  borderRadius: 999,
  background: '#0a84ff',
  border: '2px solid #fff',
  boxSizing: 'border-box',
  cursor: 'nwse-resize',
  touchAction: 'none',
};

export const noteTextStyle: CSSProperties = {
  font: '600 16px system-ui, sans-serif',
  lineHeight: 1.3,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  padding: '0.2em 0.4em',
  borderRadius: 6,
  background: 'rgba(17, 24, 39, 0.82)',
};

/** Pasted text and pictures over a shared screen: everyone sees, moves and resizes them. */
export function ScreenNotes({ rect, inks, mode, onChange, onEdit, onErase }: ScreenNotesProps) {
  const drag = useRef<Drag | null>(null);
  const [placed, setPlaced] = useState<Placement | null>(null);

  // Hand back to the shared copy once it has caught up with the drop.
  useEffect(() => {
    if (!drag.current) {
      setPlaced(null);
    }
  }, [inks]);

  const start = (event: PointerEvent<HTMLElement>, ink: ScreenInk, resizing: boolean) => {
    if (mode === 'idle' || !ink.note) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (mode === 'erase') {
      onErase([ink.strokeId]);
      return;
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const box = event.currentTarget.closest('[data-note]')?.getBoundingClientRect();
    drag.current = {
      strokeId: ink.strokeId,
      resizing,
      fromX: event.clientX,
      fromY: event.clientY,
      x: ink.points[0] ?? 0,
      y: ink.points[1] ?? 0,
      scale: ink.note.scale,
      width: Math.max(1, box?.width ?? 1),
    };
  };

  const move = (event: PointerEvent<HTMLElement>, note: ScreenNote) => {
    const from = drag.current;
    if (!from || rect.width <= 0 || rect.height <= 0) {
      return;
    }
    event.stopPropagation();
    const dx = event.clientX - from.fromX;
    const dy = event.clientY - from.fromY;
    const within = (value: number) => Math.min(0.98, Math.max(0, value));
    setPlaced(
      from.resizing
        ? {
            strokeId: from.strokeId,
            x: from.x,
            y: from.y,
            scale: clampNoteScale(note.kind, from.scale * ((from.width + dx) / from.width)),
          }
        : {
            strokeId: from.strokeId,
            x: within(from.x + dx / rect.width),
            y: within(from.y + dy / rect.height),
            scale: from.scale,
          },
    );
  };

  const end = (event: PointerEvent<HTMLElement>, ink: ScreenInk) => {
    if (!drag.current) {
      return;
    }
    event.stopPropagation();
    drag.current = null;
    if (ink.note && placed?.strokeId === ink.strokeId) {
      onChange(ink, {
        points: [placed.x, placed.y],
        note: { ...ink.note, scale: placed.scale },
      });
    }
  };

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 4, pointerEvents: 'none' }}>
      {inks.map((ink) => {
        const { note } = ink;
        if (!note) {
          return null;
        }
        const at =
          placed?.strokeId === ink.strokeId
            ? placed
            : { x: ink.points[0] ?? 0, y: ink.points[1] ?? 0, scale: note.scale };
        return (
          <div
            key={ink.strokeId}
            data-note={ink.strokeId}
            aria-label={note.kind === 'text' ? 'Text on screen' : 'Picture on screen'}
            onPointerDown={(event) => start(event, ink, false)}
            onPointerMove={(event) => move(event, note)}
            onPointerUp={(event) => end(event, ink)}
            onPointerCancel={(event) => end(event, ink)}
            onDoubleClick={() => mode === 'move' && note.kind === 'text' && onEdit(ink)}
            style={{
              position: 'absolute',
              left: rect.x + at.x * rect.width,
              top: rect.y + at.y * rect.height,
              width: note.kind === 'image' ? at.scale * rect.width : 'max-content',
              maxWidth: note.kind === 'text' ? (1 - at.x) * rect.width : undefined,
              pointerEvents: mode === 'idle' ? 'none' : 'auto',
              touchAction: 'none',
              userSelect: 'none',
              cursor: mode === 'erase' ? 'cell' : 'move',
              outline: mode === 'move' ? '1px dashed rgba(255, 255, 255, 0.8)' : 'none',
            }}
          >
            {note.kind === 'text' ? (
              <div style={{ ...noteTextStyle, color: ink.color, fontSize: at.scale * rect.height }}>
                {note.text}
              </div>
            ) : (
              <img
                src={note.src}
                alt=""
                draggable={false}
                style={{ display: 'block', width: '100%', height: 'auto' }}
              />
            )}
            {mode === 'move' && (
              <span
                aria-label="Resize"
                style={handle}
                onPointerDown={(event) => start(event, ink, true)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
