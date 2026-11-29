import { createElement, useEffect, useRef, useState, type DragEvent } from 'react';
import { uploadableFromBrowserFile } from '../../files/browser';
import { colors } from '../../theme';
import { shortcutFor, type BoardSurfaceProps, type ClientPoint } from './board-surface';

export type { BoardShortcut, BoardSurfaceProps, ClientPoint } from './board-surface';

function filesFromClipboard(data: DataTransfer | null): File[] {
  if (!data) {
    return [];
  }
  const listed = [...data.files];
  if (listed.length > 0) {
    return listed;
  }
  const files: File[] = [];
  for (const item of data.items) {
    if (item.kind === 'file') {
      const file = item.getAsFile();
      if (file) {
        files.push(file);
      }
    }
  }
  return files;
}

function isTyping(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null;
  return (
    node !== null &&
    (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA' || node.isContentEditable === true)
  );
}

export function BoardSurface({
  children,
  onFiles,
  onText,
  onShortcut,
  disabled = false,
}: BoardSurfaceProps) {
  const [over, setOver] = useState(false);
  const pointer = useRef<ClientPoint | null>(null);

  const highlight = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled) {
      setOver(true);
    }
  };

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (disabled || isTyping(event.target)) {
        return;
      }
      const files = filesFromClipboard(event.clipboardData);
      if (files.length > 0) {
        event.preventDefault();
        onFiles(files.map(uploadableFromBrowserFile), pointer.current);
        return;
      }
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (text.trim() !== '') {
        event.preventDefault();
        onText(text, pointer.current);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.altKey) {
        return;
      }
      const shortcut = shortcutFor(event.key, event.ctrlKey || event.metaKey);
      if (shortcut) {
        event.preventDefault();
        onShortcut(shortcut);
      }
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKey);
    };
  }, [disabled, onFiles, onText, onShortcut]);

  return createElement(
    'div',
    {
      'aria-label': 'Whiteboard. Paste or drop text, images and files.',
      onMouseMove: (event: { clientX: number; clientY: number }) => {
        pointer.current = { clientX: event.clientX, clientY: event.clientY };
      },
      onMouseLeave: () => {
        pointer.current = null;
      },
      onDragEnter: highlight,
      onDragOver: highlight,
      onDragLeave: () => setOver(false),
      onDrop: (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setOver(false);
        if (disabled) {
          return;
        }
        const at = { clientX: event.clientX, clientY: event.clientY };
        const files = [...event.dataTransfer.files].map(uploadableFromBrowserFile);
        if (files.length > 0) {
          onFiles(files, at);
          return;
        }
        const text = event.dataTransfer.getData('text/plain');
        if (text.trim() !== '') {
          onText(text, at);
        }
      },
      style: {
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        userSelect: 'none',
        outline: over ? `2px solid ${colors.primary}` : 'none',
        outlineOffset: -2,
      },
    },
    children,
  );
}
