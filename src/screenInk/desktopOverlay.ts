import { useEffect, useRef } from 'react';
import type { ScreenInk, ScreenInkDraft } from './screenInk';

/**
 * The desktop app's see-through window over the whole shared monitor, so the sharer
 * sees the marks on top of whatever app they are presenting and can draw there too.
 * Exposed by desktop/preload.js; absent in the browser.
 */
export interface DesktopInkOverlay {
  readonly available: true;
  show(): void;
  hide(): void;
  setInks(inks: readonly ScreenInk[]): void;
  onDraw(listener: (draft: Omit<ScreenInkDraft, 'id' | 'targetPeerId'>) => void): () => void;
  onErase(listener: (strokeIds: string[]) => void): () => void;
  onClear(listener: () => void): () => void;
}

export function desktopInkOverlay(): DesktopInkOverlay | null {
  const overlay = (globalThis as { collabOverlay?: DesktopInkOverlay }).collabOverlay;
  return overlay?.available === true ? overlay : null;
}

export interface DesktopInkOverlayOptions {
  readonly sharing: boolean;
  readonly selfPeerId: string | null;
  readonly inks: readonly ScreenInk[];
  readonly onDraw: (draft: Omit<ScreenInkDraft, 'id'>) => void;
  readonly onErase: (targetPeerId: string, strokeIds: readonly string[]) => void;
  readonly onClear: (targetPeerId: string) => void;
}

/** Keeps the desktop overlay in step with this participant's own share. Returns whether it is in use. */
export function useDesktopInkOverlay({
  sharing,
  selfPeerId,
  inks,
  onDraw,
  onErase,
  onClear,
}: DesktopInkOverlayOptions): boolean {
  const overlay = desktopInkOverlay();
  const active = overlay !== null && sharing && selfPeerId !== null;
  const handlers = useRef({ selfPeerId, onDraw, onErase, onClear });
  handlers.current = { selfPeerId, onDraw, onErase, onClear };

  useEffect(() => {
    if (!overlay || !active) {
      return;
    }
    overlay.show();
    const off = [
      overlay.onDraw((draft) => {
        const target = handlers.current.selfPeerId;
        if (target) {
          handlers.current.onDraw({ ...draft, targetPeerId: target });
        }
      }),
      overlay.onErase((strokeIds) => {
        const target = handlers.current.selfPeerId;
        if (target) {
          handlers.current.onErase(target, strokeIds);
        }
      }),
      overlay.onClear(() => {
        const target = handlers.current.selfPeerId;
        if (target) {
          handlers.current.onClear(target);
        }
      }),
    ];
    return () => {
      for (const stop of off) {
        stop();
      }
      overlay.setInks([]);
      overlay.hide();
    };
  }, [overlay, active]);

  useEffect(() => {
    if (overlay && active) {
      overlay.setInks(inks);
    }
  }, [overlay, active, inks]);

  return active;
}
