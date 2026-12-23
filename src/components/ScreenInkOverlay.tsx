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
  type ScreenNote,
} from '../screenInk/screenInk';
import { imageFrom, readNoteImage } from '../screenInk/noteImage';
import { ScreenNotes, noteTextStyle } from './ScreenNotes';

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
  /** Our own share: open the floating window by itself when we leave for another tab. */
  autoFloat?: boolean;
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

type Tool = 'pen' | 'eraser' | 'text' | 'move';

/** A text being typed onto the screen, new or reopened for editing. */
interface TextDraft {
  readonly x: number;
  readonly y: number;
  readonly value: string;
  readonly scale: number;
  readonly color: string;
  readonly strokeId?: string;
}

const CURSORS: Record<Tool, string> = {
  pen: 'crosshair',
  eraser: 'cell',
  text: 'text',
  move: 'default',
};

const TEXT_SCALE = 0.035;
/** Pictures land at most this wide and tall, as a share of the shared screen. */
const IMAGE_REACH = 0.4;

function isTyping(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return (
    typeof element?.closest === 'function' &&
    element.closest('input, textarea, select, [contenteditable="true"], .monaco-editor') !== null
  );
}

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
  autoFloat = false,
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
  const [draft, setDraft] = useState<TextDraft | null>(null);
  const committed = useRef<TextDraft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Where the pointer last was over the shared screen; pasted things land there. */
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);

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

  const putNote = useCallback(
    (
      note: ScreenNote,
      points: number[],
      options: { strokeId?: string | undefined; color?: string } = {},
    ) =>
      onDraw({
        targetPeerId,
        strokeId: options.strokeId ?? newId(),
        color: options.color ?? color,
        width: INK_WIDTHS[0],
        points,
        note,
      }),
    [color, onDraw, targetPeerId],
  );

  const putImage = useCallback(
    async (file: Blob) => {
      const at = pointer.current;
      const image = await readNoteImage(file);
      if (!image) {
        setProblem('Imaginea nu a putut fi citită.');
        return;
      }
      setProblem(null);
      const natural = image.width / Math.max(1, rect.width);
      const tallest =
        (IMAGE_REACH * rect.height * image.width) / image.height / Math.max(1, rect.width);
      const scale = Math.min(IMAGE_REACH, tallest, natural);
      const spot = at ? toUnit(rect, at.x, at.y) : [0.3, 0.3];
      putNote({ kind: 'image', src: image.src, scale }, [
        Math.min(spot[0] ?? 0, 1 - scale),
        Math.min(spot[1] ?? 0, 1 - IMAGE_REACH),
      ]);
      setTool('move');
      setDrawing(true);
    },
    [putNote, rect],
  );

  // Ctrl+V works while drawing, or simply with the pointer over the shared screen.
  useEffect(() => {
    if (!video) {
      return;
    }
    const view = video.ownerDocument.defaultView ?? window;
    const onMove = (event: globalThis.PointerEvent) => {
      const box = video.getBoundingClientRect();
      const x = event.clientX - box.left;
      const y = event.clientY - box.top;
      const inside = x >= 0 && y >= 0 && x <= box.width && y <= box.height;
      pointer.current = inside ? { x, y } : null;
    };
    const onPaste = (event: ClipboardEvent) => {
      if (isTyping(event.target) || (!drawing && !pointer.current)) {
        return;
      }
      const image = imageFrom(event.clipboardData);
      const text = event.clipboardData?.getData('text/plain').trim() ?? '';
      if (!image && text === '') {
        return;
      }
      event.preventDefault();
      // The whiteboard listens too; this paste was meant for the shared screen.
      event.stopImmediatePropagation();
      if (image) {
        void putImage(image);
        return;
      }
      const at = pointer.current;
      putNote(
        { kind: 'text', text, scale: TEXT_SCALE },
        at ? toUnit(rect, at.x, at.y) : [0.3, 0.3],
      );
      setTool('move');
      setDrawing(true);
    };
    view.addEventListener('pointermove', onMove, true);
    view.addEventListener('paste', onPaste, true);
    return () => {
      view.removeEventListener('pointermove', onMove, true);
      view.removeEventListener('paste', onPaste, true);
    };
  }, [video, drawing, putImage, putNote, rect]);

  const commitDraft = () => {
    if (!draft || committed.current === draft) {
      return;
    }
    // Enter closes the field, and closing it blurs it: one text, not two.
    committed.current = draft;
    setDraft(null);
    const text = draft.value.trimEnd();
    if (text.trim() === '') {
      if (draft.strokeId) {
        onErase([draft.strokeId]);
      }
      return;
    }
    putNote({ kind: 'text', text, scale: draft.scale }, [draft.x, draft.y], {
      strokeId: draft.strokeId,
      color: draft.color,
    });
  };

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
    // Leaves the chat or the editor, so Ctrl+V lands here; also finishes a text being typed.
    (event.currentTarget.ownerDocument.activeElement as HTMLElement | null)?.blur();
    if (tool === 'move') {
      return;
    }
    if (tool === 'text') {
      const [x, y] = pointAt(event);
      setDraft({ x, y, value: '', scale: TEXT_SCALE, color });
      return;
    }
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

  const openFloating = useCallback(async () => {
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
  }, [floating]);

  // A web page cannot paint over other tabs, so when the sharer leaves for one, Chrome is
  // asked to bring the marks along in the always-on-top window. No click needed.
  useEffect(() => {
    const media = typeof navigator === 'undefined' ? undefined : navigator.mediaSession;
    if (!autoFloat || !popout || !media || !pictureInPicture()) {
      return;
    }
    const action = 'enterpictureinpicture' as MediaSessionAction;
    try {
      media.setActionHandler(action, () => void openFloating());
    } catch {
      return; // This browser has the window but not the automatic opening.
    }
    return () => media.setActionHandler(action, null);
  }, [autoFloat, openFloating, popout]);

  // The floating window belongs to this share: it closes when the share ends.
  useEffect(() => () => floating?.close(), [floating]);

  const choose = (next: Tool) => {
    setTool(next);
    setDrawing(true);
  };

  const lines = inks.filter((ink) => !ink.note);

  return (
    <>
      <svg
        data-testid={`screen-ink-${targetPeerId}`}
        style={{
          ...layer,
          pointerEvents: drawing ? 'auto' : 'none',
          cursor: drawing ? CURSORS[tool] : 'default',
          touchAction: drawing ? 'none' : 'auto',
          width: '100%',
          height: '100%',
        }}
        onPointerDown={onPointerDown}
        // Otherwise the click takes the focus straight back from the text field it opened.
        onMouseDown={(event) => drawing && event.preventDefault()}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {lines.map((ink) => (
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
      <ScreenNotes
        rect={rect}
        inks={draft?.strokeId ? inks.filter((ink) => ink.strokeId !== draft.strokeId) : inks}
        mode={!drawing || tool === 'pen' ? 'idle' : tool === 'eraser' ? 'erase' : 'move'}
        onChange={(ink, change) =>
          putNote(change.note, change.points, { strokeId: ink.strokeId, color: ink.color })
        }
        onEdit={(ink) => {
          if (ink.note?.kind === 'text') {
            setDraft({
              x: ink.points[0] ?? 0,
              y: ink.points[1] ?? 0,
              value: ink.note.text,
              scale: ink.note.scale,
              color: ink.color,
              strokeId: ink.strokeId,
            });
          }
        }}
        onErase={onErase}
      />
      {draft && (
        <textarea
          // A new spot is a new field, so it takes the focus again.
          key={`${draft.x}:${draft.y}`}
          autoFocus
          aria-label="Text to put on screen"
          placeholder="Scrie aici…"
          value={draft.value}
          rows={Math.max(1, draft.value.split('\n').length)}
          cols={Math.max(12, ...draft.value.split('\n').map((row) => row.length + 2))}
          onChange={(event) => setDraft({ ...draft, value: event.target.value })}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey)) {
              event.preventDefault();
              commitDraft();
            }
          }}
          style={{
            ...noteTextStyle,
            position: 'absolute',
            left: rect.x + draft.x * rect.width,
            top: rect.y + draft.y * rect.height,
            maxWidth: (1 - draft.x) * rect.width,
            fontSize: draft.scale * rect.height,
            color: draft.color,
            zIndex: 6,
            margin: 0,
            border: 'none',
            outline: '2px solid #0a84ff',
            resize: 'none',
            overflow: 'hidden',
          }}
        />
      )}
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
            <button
              type="button"
              aria-label="Text"
              title="Text: apasă pe ecran și scrie, sau lipește cu Ctrl+V"
              aria-pressed={tool === 'text'}
              onClick={() => choose('text')}
              style={{ ...button, background: tool === 'text' ? '#0a84ff' : button.background }}
            >
              T
            </button>
            <button
              type="button"
              aria-label="Add picture"
              title="Imagine: alege un fișier, sau lipește cu Ctrl+V"
              onClick={() => picker.current?.click()}
              style={button}
            >
              🖼️
            </button>
            <button
              type="button"
              aria-label="Move text and pictures"
              title="Mută și redimensionează textul și imaginile"
              aria-pressed={tool === 'move'}
              onClick={() => choose('move')}
              style={{ ...button, background: tool === 'move' ? '#0a84ff' : button.background }}
            >
              ✋
            </button>
            <input
              ref={picker}
              type="file"
              accept="image/*"
              aria-label="Picture file"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) {
                  void putImage(file);
                }
              }}
            />
            {problem && (
              <span role="alert" style={{ color: '#fff', font: button.font }}>
                {problem}
              </span>
            )}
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
}: Omit<ScreenInkOverlayProps, 'video' | 'popout' | 'autoFloat'> & { source: HTMLVideoElement }) {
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
