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
  inksAt,
  toUnit,
  type Rect,
  type ScreenInk,
  type ScreenInkDraft,
} from '../screenInk/screenInk';
import { attachMediaStream } from '../webrtc/attachMedia';

export interface ScreenInkOverlayProps {
  /** The video showing the shared screen; marks are laid over the part it paints. */
  video: HTMLVideoElement | null;
  inks: readonly ScreenInk[];
  targetPeerId: string;
  onDraw: (draft: Omit<ScreenInkDraft, 'id'>) => void;
  onClear: () => void;
  /** Rubs out single marks. */
  onErase: (ids: readonly string[]) => void;
  /**
   * The sharer's own screen. When set, the toolbar offers a floating window that stays
   * on top of every other app, so the sharer sees the marks while working elsewhere.
   */
  popOutStream?: MediaStream | null;
}

type Tool = 'off' | 'pen' | 'eraser';

/** Long strokes are sent in pieces, so others see them while they are being drawn. */
const FLUSH_EVERY = 24;
/** How close, in pixels, the eraser has to pass to a mark to remove it. */
const ERASER_RADIUS = 12;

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
  flexWrap: 'nowrap',
  gap: 6,
  alignItems: 'center',
  // One row only, so the toolbar never covers the screen it draws on; small tiles scroll it.
  maxWidth: 'calc(100% - 16px)',
  overflowX: 'auto',
  scrollbarWidth: 'none',
  padding: '4px 6px',
  borderRadius: 999,
  background: 'rgba(17, 24, 39, 0.82)',
  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)',
  pointerEvents: 'auto',
};

const button: CSSProperties = {
  flexShrink: 0,
  border: 'none',
  borderRadius: 999,
  padding: '4px 10px',
  font: '600 12px system-ui, sans-serif',
  color: '#fff',
  background: 'rgba(255, 255, 255, 0.16)',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

const active: CSSProperties = { ...button, background: '#0a84ff' };

const divider: CSSProperties = {
  width: 1,
  alignSelf: 'stretch',
  background: 'rgba(255, 255, 255, 0.2)',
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
    const view = video.ownerDocument.defaultView;
    const Observer = view?.ResizeObserver ?? globalThis.ResizeObserver;
    const observer = Observer ? new Observer(update) : null;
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

interface DocumentPictureInPicture {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
}

function pictureInPicture(): DocumentPictureInPicture | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return (
    (window as Window & { documentPictureInPicture?: DocumentPictureInPicture })
      .documentPictureInPicture ?? null
  );
}

/** Whether this browser can keep a window on top of other apps (Chrome and Edge on desktop). */
export function canPopOut(): boolean {
  return pictureInPicture() !== null;
}

/**
 * Lets anyone draw over a shared screen: pen, eraser, colours, sizes and clear-all.
 * Marks are kept in the shared video's own coordinates, so the sharer and every viewer
 * see them over the same spot.
 */
export function ScreenInkOverlay({
  video,
  inks,
  targetPeerId,
  onDraw,
  onClear,
  onErase,
  popOutStream,
}: ScreenInkOverlayProps) {
  const rect = useVideoRect(video);
  const [tool, setTool] = useState<Tool>('off');
  const [color, setColor] = useState<string>(INK_COLORS[0]);
  const [width, setWidth] = useState<number>(INK_WIDTHS[1]);
  const [live, setLive] = useState<number[]>([]);
  const pending = useRef<number[] | null>(null);
  const erasing = useRef<Set<string> | null>(null);
  const [popOut, setPopOut] = useState<Window | null>(null);

  const local = useCallback((event: PointerEvent<SVGSVGElement>): [number, number] => {
    const box = event.currentTarget.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  }, []);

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
      onDraw({ targetPeerId, color, width, points });
      // The next piece starts where this one ended, so the line has no gaps.
      pending.current = final ? null : points.slice(-2);
      setLive(final ? [] : points.slice(-2));
    },
    [color, onDraw, targetPeerId, width],
  );

  const rubAt = (x: number, y: number) => {
    const seen = erasing.current;
    if (!seen) {
      return;
    }
    const hits = inksAt(rect, inks, x, y, ERASER_RADIUS).filter((id) => !seen.has(id));
    if (hits.length > 0) {
      hits.forEach((id) => seen.add(id));
      onErase(hits);
    }
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (tool === 'off') {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const [x, y] = local(event);
    if (tool === 'eraser') {
      erasing.current = new Set();
      rubAt(x, y);
      return;
    }
    pending.current = [...toUnit(rect, x, y)];
    setLive(pending.current);
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const [x, y] = local(event);
    if (erasing.current) {
      rubAt(x, y);
      return;
    }
    if (!pending.current) {
      return;
    }
    pending.current = [...pending.current, ...toUnit(rect, x, y)];
    setLive(pending.current);
    if (pending.current.length >= FLUSH_EVERY * 2) {
      flush(false);
    }
  };

  const onPointerUp = () => {
    erasing.current = null;
    flush(true);
  };

  const openPopOut = async () => {
    const pip = pictureInPicture();
    if (!pip || popOut) {
      popOut?.focus();
      return;
    }
    try {
      const win = await pip.requestWindow({ width: 640, height: 400 });
      win.document.title = 'Collab — your shared screen';
      Object.assign(win.document.body.style, {
        margin: '0',
        background: '#000',
        overflow: 'hidden',
      });
      win.addEventListener('pagehide', () => setPopOut(null), { once: true });
      setPopOut(win);
    } catch (error) {
      console.warn('[collab] could not open the floating window', error);
    }
  };

  // The floating window belongs to this share: close it when the share ends.
  useEffect(() => () => popOut?.close(), [popOut]);

  const cursor = tool === 'pen' ? 'crosshair' : tool === 'eraser' ? 'cell' : 'default';
  const drawing = tool !== 'off';

  return (
    <>
      <svg
        data-testid={`screen-ink-${targetPeerId}`}
        style={{
          ...layer,
          pointerEvents: drawing ? 'auto' : 'none',
          cursor,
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
            d={pathOf(rect, ink.points.length === 2 ? [...ink.points, ...ink.points] : ink.points)}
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
      <div style={toolbar} role="toolbar" aria-label="Screen drawing tools">
        <button
          type="button"
          style={drawing ? active : button}
          aria-pressed={drawing}
          aria-label={drawing ? 'Stop drawing on screen' : 'Draw on screen'}
          onClick={() => setTool((current) => (current === 'off' ? 'pen' : 'off'))}
        >
          {drawing ? '✓ Done' : '✏️ Draw'}
        </button>
        {drawing && (
          <>
            <button
              type="button"
              style={tool === 'pen' ? active : button}
              aria-pressed={tool === 'pen'}
              aria-label="Pen"
              onClick={() => setTool('pen')}
            >
              ✏️ Pen
            </button>
            <button
              type="button"
              style={tool === 'eraser' ? active : button}
              aria-pressed={tool === 'eraser'}
              aria-label="Eraser"
              onClick={() => setTool('eraser')}
            >
              🩹 Eraser
            </button>
            <span style={divider} />
            {INK_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Ink colour ${swatch}`}
                aria-pressed={swatch === color}
                onClick={() => {
                  setColor(swatch);
                  setTool('pen');
                }}
                style={{
                  flexShrink: 0,
                  width: 20,
                  height: 20,
                  borderRadius: 999,
                  padding: 0,
                  cursor: 'pointer',
                  background: swatch,
                  border: swatch === color ? '2px solid #fff' : '2px solid rgba(255,255,255,0.35)',
                  boxShadow: swatch === color ? '0 0 0 2px #0a84ff' : 'none',
                }}
              />
            ))}
            <label
              title="Any colour"
              style={{ ...button, padding: '2px 6px', display: 'flex', alignItems: 'center' }}
            >
              🎨
              <input
                type="color"
                aria-label="Custom ink colour"
                value={color}
                onChange={(event) => {
                  setColor(event.target.value);
                  setTool('pen');
                }}
                style={{ width: 22, height: 18, border: 'none', padding: 0, background: 'none' }}
              />
            </label>
            <span style={divider} />
            {INK_WIDTHS.map((size) => (
              <button
                key={size}
                type="button"
                aria-label={`Pen size ${size}`}
                aria-pressed={size === width}
                onClick={() => {
                  setWidth(size);
                  setTool('pen');
                }}
                style={{
                  ...(size === width ? active : button),
                  width: 26,
                  height: 26,
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span
                  style={{
                    width: size + 2,
                    height: size + 2,
                    borderRadius: 999,
                    background: color,
                  }}
                />
              </button>
            ))}
          </>
        )}
        {inks.length > 0 && (
          <button type="button" style={button} aria-label="Clear drawings" onClick={onClear}>
            🧽 Clear all
          </button>
        )}
        {popOutStream && canPopOut() && (
          <button
            type="button"
            style={popOut ? active : button}
            aria-label="Show my screen with drawings in a floating window"
            title="Keeps your screen and everyone's drawings on top of other apps"
            onClick={() => void openPopOut()}
          >
            🗔 Float
          </button>
        )}
      </div>
      {popOut &&
        popOutStream &&
        createPortal(
          <FloatingScreen
            stream={popOutStream}
            inks={inks}
            targetPeerId={targetPeerId}
            onDraw={onDraw}
            onClear={onClear}
            onErase={onErase}
          />,
          popOut.document.body,
        )}
    </>
  );
}

/** The sharer's own screen with the live marks, shown in an always-on-top window. */
function FloatingScreen({
  stream,
  ...ink
}: Omit<ScreenInkOverlayProps, 'video' | 'popOutStream'> & { stream: MediaStream }) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (!video) {
      return;
    }
    video.muted = true;
    return attachMediaStream(video, stream);
  }, [stream, video]);
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000' }}>
      <video
        ref={setVideo}
        autoPlay
        playsInline
        muted
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
      />
      <ScreenInkOverlay video={video} {...ink} />
    </div>
  );
}
