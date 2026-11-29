import { useRef, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../../theme';
import { movedBox, resizedBox, type BoardBox, type BoardSize } from '../../whiteboard/boardItems';

export interface DragCallbacks {
  readonly onStart?: () => void;
  readonly onMove: (dx: number, dy: number) => void;
  readonly onEnd: (moved: boolean) => void;
}

const TAP_SLOP = 4;

export function useDragResponder(enabled: boolean, callbacks: DragCallbacks) {
  const start = useRef({ x: 0, y: 0, moved: false });
  const latest = useRef(callbacks);
  latest.current = callbacks;

  if (!enabled) {
    return {};
  }
  const finish = (): void => latest.current.onEnd(start.current.moved);
  return {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (event: GestureResponderEvent) => {
      start.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, moved: false };
      latest.current.onStart?.();
    },
    onResponderMove: (event: GestureResponderEvent) => {
      const dx = event.nativeEvent.pageX - start.current.x;
      const dy = event.nativeEvent.pageY - start.current.y;
      if (!start.current.moved && Math.hypot(dx, dy) < TAP_SLOP) {
        return;
      }
      start.current.moved = true;
      latest.current.onMove(dx, dy);
    },
    onResponderRelease: finish,
    onResponderTerminate: finish,
  };
}

export interface BoardFrameProps {
  readonly box: BoardBox;
  readonly page: BoardSize;
  readonly label: string;
  readonly selected: boolean;
  readonly interactive: boolean;
  readonly dragBody?: boolean;
  readonly autoHeight?: boolean;
  readonly lockAspect?: boolean;
  readonly minW?: number;
  readonly minH?: number;
  readonly header?: ReactNode;
  readonly actions?: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
  readonly onSelect: () => void;
  readonly onOpen?: () => void;
  readonly onChange: (box: BoardBox, final: boolean) => void;
  readonly onRemove: () => void;
  readonly onDragState?: (dragging: boolean) => void;
  readonly children: ReactNode;
}

const DOUBLE_TAP_MS = 350;

export function BoardFrame({
  box,
  page,
  label,
  selected,
  interactive,
  dragBody = true,
  autoHeight = false,
  lockAspect = false,
  minW = 0.03,
  minH = 0.03,
  header,
  actions,
  style,
  onSelect,
  onOpen,
  onChange,
  onRemove,
  onDragState,
  children,
}: BoardFrameProps) {
  const origin = useRef(box);
  const current = useRef(box);
  const lastTap = useRef(0);

  const begin = (): void => {
    origin.current = box;
    current.current = box;
    onSelect();
    onDragState?.(true);
  };

  const move = useDragResponder(interactive, {
    onStart: begin,
    onMove: (dx, dy) => {
      current.current = movedBox(origin.current, dx / page.width, dy / page.height);
      onChange(current.current, false);
    },
    onEnd: (moved) => {
      onDragState?.(false);
      if (moved) {
        onChange(current.current, true);
        return;
      }
      const now = Date.now();
      if (now - lastTap.current < DOUBLE_TAP_MS) {
        onOpen?.();
      }
      lastTap.current = now;
    },
  });

  const resize = useDragResponder(interactive, {
    onStart: begin,
    onMove: (dx, dy) => {
      current.current = resizedBox(
        origin.current,
        dx / page.width,
        dy / page.height,
        minW,
        minH,
        lockAspect,
      );
      onChange(current.current, false);
    },
    onEnd: (moved) => {
      onDragState?.(false);
      if (moved) {
        onChange(current.current, true);
      }
    },
  });

  const height = box.h * page.height;
  return (
    <View
      pointerEvents={interactive ? 'auto' : 'none'}
      accessibilityLabel={label}
      style={[
        styles.frame,
        {
          left: box.x * page.width,
          top: box.y * page.height,
          width: box.w * page.width,
        },
        autoHeight ? { minHeight: height } : { height },
        selected && styles.selected,
        style,
      ]}
      {...(dragBody ? move : {})}
    >
      {header ? (
        <View style={styles.header} {...(dragBody ? {} : move)}>
          {header}
        </View>
      ) : null}
      {children}
      {selected && interactive && (
        <>
          <View style={styles.actions}>
            {actions}
            <Pressable
              style={styles.action}
              onPress={onRemove}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${label}`}
            >
              <MaterialCommunityIcons name="close" size={14} color={colors.text} />
            </Pressable>
          </View>
          <View
            style={styles.handle}
            accessibilityRole="adjustable"
            accessibilityLabel={`Resize ${label}`}
            {...resize}
          />
        </>
      )}
    </View>
  );
}

export function FrameAction({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={styles.action}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <MaterialCommunityIcons name={icon} size={14} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: {
    position: 'absolute',
    minWidth: 14,
    minHeight: 14,
    borderWidth: 1.5,
    borderColor: 'transparent',
    borderRadius: 4,
  },
  selected: {
    borderColor: colors.primary,
    borderStyle: 'dashed',
  },
  header: {
    flexShrink: 0,
  },
  actions: {
    position: 'absolute',
    top: -30,
    right: -2,
    flexDirection: 'row',
    gap: 4,
  },
  action: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
  },
  handle: {
    position: 'absolute',
    right: -8,
    bottom: -8,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: colors.primary,
  },
});
