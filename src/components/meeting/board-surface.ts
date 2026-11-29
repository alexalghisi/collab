import type { ReactNode } from 'react';
import type { UploadableFile } from '../../files/upload';

export interface ClientPoint {
  readonly clientX: number;
  readonly clientY: number;
}

export type BoardShortcut =
  | 'delete'
  | 'escape'
  | 'undo'
  | 'duplicate'
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'text'
  | 'note'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow';

export interface BoardSurfaceProps {
  readonly children: ReactNode;
  readonly onFiles: (files: UploadableFile[], at: ClientPoint | null) => void;
  readonly onText: (text: string, at: ClientPoint | null) => void;
  readonly onShortcut: (shortcut: BoardShortcut) => void;
  readonly disabled?: boolean;
}

const KEY_SHORTCUTS: Readonly<Record<string, BoardShortcut>> = {
  delete: 'delete',
  backspace: 'delete',
  escape: 'escape',
  v: 'select',
  p: 'pen',
  h: 'highlighter',
  e: 'eraser',
  t: 'text',
  n: 'note',
  r: 'rect',
  o: 'ellipse',
  l: 'line',
  a: 'arrow',
};

export function shortcutFor(key: string, modifier: boolean): BoardShortcut | null {
  const name = key.toLowerCase();
  if (modifier) {
    return name === 'z' ? 'undo' : name === 'd' ? 'duplicate' : null;
  }
  return KEY_SHORTCUTS[name] ?? null;
}
