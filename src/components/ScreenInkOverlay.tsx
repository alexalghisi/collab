import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  INK_COLORS,
  INK_WIDTHS,
  containRect,
  strokesNear,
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
  onErase: (strokeIds: string[]) => void;
  onClear: () => void;
  /** Offer the floating always-on-top window. Off inside that window itself. */
  popout?: boolean;
}

/** How far from the pointer the eraser reaches, in pixels. */
const ERASER_RADIUS = 10;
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
  flexWrap: 'wrap',
  justifyContent: 'center',
  // Centred with left/translate, the box would otherwise shrink to half the tile and wrap.
  width: 'max-content',
  // Keeps clear of the tile's Expand button in the top-right corner.
  maxWidth: 'calc(100% - 96px)',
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
    // The video may live in the floating window, whose own realm must do the observing.
    const view = (video.ownerDocument.defaultView ?? window) as typeof window;
    const Observer =
      view.ResizeObserver ?? (typeof ResizeObserver === 'undefined' ? null : ResizeObserver);
    const observer = Observer ? new Observer(update) : null;
    observer?.observe(video);
    video.addEventListener('loadedmetadata', update);
    video.addEventListener('resize', update);
    view.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      video.removeEventListener('loadedmetadata', update);
      video.removeEventListener('resize', update);
      view.removeEventListener('resize', update);
    };
  }, [video]);
  return rect;
}

type Tool = 'pen' | 'eraser';

interface PictureInPictureHost {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
}

function pictureInPicture(): PictureInPictureHost | null {
  const host = (globalThis as { documentPictureInPicture?: PictureInPictureHost })
    .documentPictureInPicture;
  return host && typeof host.requestWindow === 'function' ? host : null;
}

function newId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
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
  onErase,
  onClear,
  popout = true,
}: ScreenInkOverlayProps) {
  const rect = useVideoRect(video);
  const [drawing, setDrawing] = useState(false);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState<string>(INK_COLORS[0]);
  const [width, setWidth] = useState<number>(INK_WIDTHS[0]);
  const [live, setLive] = useState<number[]>([]);
  const pending = useRef<number[] | null>(null);
  const strokeId = useRef<string>('');
  const erasing = useRef(false);
  const [floating, setFloating] = useState<Window | null>(null);

  const pointAt = useCallback(
    (event: PointerEvent<SVGSVGElement>): [number, number] => {
      const box = event.currentTarget.getBoundingClientRect();
      return toUnit(rect, event.clientX - box.left, event.clientY - box.top);
    },
    [rect],
  );

  const eraseAt = useCallback(
    (event: PointerEvent<SVGSVGElement>) => {
      const box = event.currentTarget.getBoundingClientRect();
      const hits = strokesNear(
        inks,
        rect,
        event.clientX - box.left,
        event.clientY - box.top,
        ERASER_RADIUS,
      );
      if (hits.length > 0) {
        onErase(hits);
      }
    },
    [inks, onErase, rect],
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
      onDraw({ targetPeerId, strokeId: strokeId.current, color, width, points });
      // The next piece starts where this one ended, so the line has no gaps.
      pending.current = final ? null : points.slice(-2);
      setLive(final ? [] : points.slice(-2));
    },
    [color, onDraw, targetPeerId, width],
  );

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (!drawing) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    if (tool === 'eraser') {
      erasing.current = true;
      eraseAt(event);
      return;
    }
    strokeId.current = newId();
    pending.current = [...pointAt(event)];
    setLive(pending.current);
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (erasing.current) {
      eraseAt(event);
      return;
    }
    if (!pending.current) {
      return;
    }
    pending.current = [...pending.current, ...pointAt(event)];
    setLive(pending.current);
    if (pending.current.length >= FLUSH_EVERY * 2) {
      flush(false);
    }
  };

  const onPointerUp = () => {
    erasing.current = false;
    flush(true);
  };

  const canFloat = popout && !drawing && pictureInPicture() !== null && video !== null;

  const openFloating = async () => {
    const host = pictureInPicture();
    if (!host || floating) {
      floating?.focus();
      return;
    }
    try {
      const win = await host.requestWindow({ width: 640, height: 400 });
      win.document.title = 'Collab · desen pe ecran';
      win.document.body.style.cssText = 'margin:0;background:#000;overflow:hidden;';
      win.addEventListener('pagehide', () => setFloating(null), { once: true });
      setFloating(win);
    } catch {
      setFloating(null);
    }
  };

  // The floating window belongs to this share: it closes when the share ends.
  useEffect(() => () => floating?.close(), [floating]);

  const choose = (next: Tool) => {
    setTool(next);
    setDrawing(true);
  };

  return (
    <>
      <svg
        data-testid={`screen-ink-${targetPeerId}`}
        style={{
          ...layer,
          pointerEvents: drawing ? 'auto' : 'none',
          cursor: drawing ? (tool === 'eraser' ? 'cell' : 'crosshair') : 'default',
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
            data-stroke={ink.strokeId}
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
            strokeWidth={width}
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
        {drawing && (
          <>
            {INK_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Ink colour ${swatch}`}
                aria-pressed={tool === 'pen' && swatch === color}
                onClick={() => {
                  setColor(swatch);
                  choose('pen');
                }}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 999,
                  padding: 0,
                  cursor: 'pointer',
                  background: swatch,
                  border:
                    tool === 'pen' && swatch === color ? '2px solid #fff' : '2px solid transparent',
                }}
              />
            ))}
            <button
              type="button"
              aria-label="Pen size"
              title="Grosime: subțire / medie / groasă"
              data-size={width}
              onClick={() => {
                const at = INK_WIDTHS.indexOf(width as (typeof INK_WIDTHS)[number]);
                setWidth(INK_WIDTHS[(at + 1) % INK_WIDTHS.length] ?? INK_WIDTHS[0]);
                choose('pen');
              }}
              style={{
                ...button,
                width: 28,
                height: 22,
                padding: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span
                style={{
                  width: width + 2,
                  height: width + 2,
                  borderRadius: 999,
                  background: color,
                  display: 'block',
                }}
              />
            </button>
            <button
              type="button"
              aria-label="Eraser"
              title="Radieră: trage peste o linie ca s-o ștergi"
              aria-pressed={tool === 'eraser'}
              onClick={() => choose('eraser')}
              style={{ ...button, background: tool === 'eraser' ? '#0a84ff' : button.background }}
            >
              🩹
            </button>
          </>
        )}
        {inks.length > 0 && (
          <button
            type="button"
            style={button}
            aria-label="Clear drawings"
            title="Șterge tot"
            onClick={onClear}
          >
            {drawing ? '🧽' : '🧽 Șterge tot'}
          </button>
        )}
        {canFloat && (
          <button
            type="button"
            style={{ ...button, background: floating ? '#0a84ff' : button.background }}
            aria-label="Open floating drawing window"
            title="Fereastră mică, mereu deasupra, cu ecranul și desenele"
            onClick={() => void openFloating()}
          >
            🪟 Plutitor
          </button>
        )}
      </div>
      {floating &&
        video &&
        createPortal(
          <FloatingInk
            source={video}
            inks={inks}
            targetPeerId={targetPeerId}
            onDraw={onDraw}
            onErase={onErase}
            onClear={onClear}
          />,
          floating.document.body,
        )}
    </>
  );
}

/** The shared screen and its marks, inside the always-on-top floating window. */
function FloatingInk({
  source,
  ...ink
}: Omit<ScreenInkOverlayProps, 'video' | 'popout'> & { source: HTMLVideoElement }) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (!video) {
      return;
    }
    const sync = () => {
      if (video.srcObject !== source.srcObject) {
        video.srcObject = source.srcObject;
        void video.play().catch(() => undefined);
      }
    };
    sync();
    const timer = setInterval(sync, 1000);
    return () => clearInterval(timer);
  }, [source, video]);
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000' }}>
      <video
        ref={setVideo}
        autoPlay
        playsInline
        muted
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'contain',
        }}
      />
      <ScreenInkOverlay video={video} {...ink} popout={false} />
    </div>
  );
}
