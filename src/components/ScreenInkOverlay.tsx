import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import {
  INK_COLORS,
  containRect,
  toUnit,
  type Rect,
  type ScreenInk,
  type ScreenInkDraft,
} from '../screenInk/screenInk';

export interface ScreenInkOverlayProps {
  /** The video showing the shared screen; marks are laid over the part it paints. */
  video: HTMLVideoElement | null;
  inks: readonly ScreenInk[];
  targetPeerId: string;
  onDraw: (draft: Omit<ScreenInkDraft, 'id'>) => void;
  onClear: () => void;
}

const INK_WIDTH = 4;
/** Long strokes are sent in pieces, so others see them while they are being drawn. */
const FLUSH_EVERY = 24;

const layer: CSSProperties = {
  position: 'absolute',
  inset: 0,
  zIndex: 4,
  pointerEvents: 'none',
};

const toolbar: CSSProperties = {
  position: 'absolute',
  top: 8,
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 5,
  display: 'flex',
  gap: 6,
  alignItems: 'center',
  padding: '4px 6px',
  borderRadius: 999,
  background: 'rgba(17, 24, 39, 0.78)',
  pointerEvents: 'auto',
};

const button: CSSProperties = {
  border: 'none',
  borderRadius: 999,
  padding: '4px 10px',
  font: '600 12px system-ui, sans-serif',
  color: '#fff',
  background: 'rgba(255, 255, 255, 0.16)',
  cursor: 'pointer',
};

function pathOf(rect: Rect, points: readonly number[]): string {
  let d = '';
  for (let i = 0; i + 1 < points.length; i += 2) {
    const x = rect.x + (points[i] ?? 0) * rect.width;
    const y = rect.y + (points[i + 1] ?? 0) * rect.height;
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

function useVideoRect(video: HTMLVideoElement | null): Rect {
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, width: 0, height: 0 });
  useEffect(() => {
    if (!video) {
      return;
    }
    const update = () => {
      const next = containRect(
        video.clientWidth,
        video.clientHeight,
        video.videoWidth,
        video.videoHeight,
      );
      setRect((current) =>
        current.x === next.x &&
        current.y === next.y &&
        current.width === next.width &&
        current.height === next.height
          ? current
          : next,
      );
    };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(video);
    video.addEventListener('loadedmetadata', update);
    video.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      video.removeEventListener('loadedmetadata', update);
      video.removeEventListener('resize', update);
    };
  }, [video]);
  return rect;
}

/**
 * Lets anyone draw over a shared screen. Marks are kept in the shared video's own
 * coordinates, so the sharer and every viewer see them over the same spot.
 */
export function ScreenInkOverlay({
  video,
  inks,
  targetPeerId,
  onDraw,
  onClear,
}: ScreenInkOverlayProps) {
  const rect = useVideoRect(video);
  const [drawing, setDrawing] = useState(false);
  const [color, setColor] = useState<string>(INK_COLORS[0]);
  const [live, setLive] = useState<number[]>([]);
  const pending = useRef<number[] | null>(null);

  const pointAt = useCallback(
    (event: PointerEvent<SVGSVGElement>): [number, number] => {
      const box = event.currentTarget.getBoundingClientRect();
      return toUnit(rect, event.clientX - box.left, event.clientY - box.top);
    },
    [rect],
  );

  const flush = useCallback(
    (final: boolean) => {
      const points = pending.current;
      if (!points || points.length < 4) {
        if (final) {
          pending.current = null;
          setLive([]);
        }
        return;
      }
      onDraw({ targetPeerId, color, width: INK_WIDTH, points });
      // The next piece starts where this one ended, so the line has no gaps.
      pending.current = final ? null : points.slice(-2);
      setLive(final ? [] : points.slice(-2));
    },
    [color, onDraw, targetPeerId],
  );

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (!drawing) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pending.current = [...pointAt(event)];
    setLive(pending.current);
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!pending.current) {
      return;
    }
    pending.current = [...pending.current, ...pointAt(event)];
    setLive(pending.current);
    if (pending.current.length >= FLUSH_EVERY * 2) {
      flush(false);
    }
  };

  const onPointerUp = () => flush(true);

  return (
    <>
      <svg
        data-testid={`screen-ink-${targetPeerId}`}
        style={{
          ...layer,
          pointerEvents: drawing ? 'auto' : 'none',
          cursor: drawing ? 'crosshair' : 'default',
          touchAction: drawing ? 'none' : 'auto',
          width: '100%',
          height: '100%',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {inks.map((ink) => (
          <path
            key={ink.id}
            data-ink={ink.id}
            d={pathOf(rect, ink.points)}
            stroke={ink.color}
            strokeWidth={ink.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ))}
        {live.length >= 2 && (
          <path
            d={pathOf(rect, live.length === 2 ? [...live, ...live] : live)}
            stroke={color}
            strokeWidth={INK_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        )}
      </svg>
      <div style={toolbar}>
        <button
          type="button"
          style={{ ...button, background: drawing ? '#0a84ff' : button.background }}
          aria-pressed={drawing}
          aria-label={drawing ? 'Stop drawing on screen' : 'Draw on screen'}
          onClick={() => setDrawing((on) => !on)}
        >
          {drawing ? '✓ Gata' : '✏️ Desenează'}
        </button>
        {drawing &&
          INK_COLORS.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Ink colour ${swatch}`}
              aria-pressed={swatch === color}
              onClick={() => setColor(swatch)}
              style={{
                width: 18,
                height: 18,
                borderRadius: 999,
                padding: 0,
                cursor: 'pointer',
                background: swatch,
                border: swatch === color ? '2px solid #fff' : '2px solid transparent',
              }}
            />
          ))}
        {inks.length > 0 && (
          <button type="button" style={button} aria-label="Clear drawings" onClick={onClear}>
            🧽 Șterge
          </button>
        )}
      </div>
    </>
  );
}
