import { View } from 'react-native';
import type { BoardSurfaceProps } from './board-surface';

export type { BoardShortcut, BoardSurfaceProps, ClientPoint } from './board-surface';

export function BoardSurface({ children }: BoardSurfaceProps) {
  return <View style={{ flex: 1 }}>{children}</View>;
}
