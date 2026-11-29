import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { colors } from '../../theme';

export interface ResizeHandleProps {
  readonly axis: 'x' | 'y';
  readonly label: string;
  readonly onDrag: (delta: number) => void;
  readonly onEnd?: () => void;
}

export const RESIZE_HANDLE_SIZE = 8;

export function ResizeHandle({ axis, label, onDrag, onEnd }: ResizeHandleProps) {
  const host = useRef<View>(null);
  const [active, setActive] = useState(false);
  const drag = useRef(onDrag);
  drag.current = onDrag;
  const end = useRef(onEnd);
  end.current = onEnd;

  useEffect(() => {
    const node = host.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function' || typeof window === 'undefined') {
      return;
    }
    let dragging = false;
    let last = 0;
    const position = (event: PointerEvent): number =>
      axis === 'x' ? event.clientX : event.clientY;
    const down = (event: PointerEvent): void => {
      dragging = true;
      last = position(event);
      setActive(true);
      node.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    };
    const move = (event: PointerEvent): void => {
      if (!dragging) {
        return;
      }
      const next = position(event);
      const delta = next - last;
      last = next;
      if (delta !== 0) {
        drag.current(delta);
      }
    };
    const up = (): void => {
      if (!dragging) {
        return;
      }
      dragging = false;
      setActive(false);
      end.current?.();
    };
    node.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      node.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [axis]);

  return (
    <View
      ref={host}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      style={[
        styles.handle,
        axis === 'x' ? styles.vertical : styles.horizontal,
        active && styles.active,
        Platform.OS === 'web'
          ? ({ cursor: axis === 'x' ? 'col-resize' : 'row-resize', touchAction: 'none' } as object)
          : null,
      ]}
    >
      <View style={[styles.grip, axis === 'x' ? styles.gripVertical : styles.gripHorizontal]} />
    </View>
  );
}

const styles = StyleSheet.create({
  handle: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.border,
  },
  vertical: {
    width: RESIZE_HANDLE_SIZE,
    alignSelf: 'stretch',
  },
  horizontal: {
    height: RESIZE_HANDLE_SIZE,
    alignSelf: 'stretch',
  },
  active: {
    backgroundColor: colors.primary,
  },
  grip: {
    borderRadius: 2,
    backgroundColor: colors.textSubtle,
  },
  gripVertical: {
    width: 3,
    height: 36,
  },
  gripHorizontal: {
    width: 36,
    height: 3,
  },
});
