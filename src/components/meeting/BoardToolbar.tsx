import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../../theme';

export type BoardTool =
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

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

export const INK_COLORS = [
  '#111827',
  '#dc2626',
  '#2563eb',
  '#16a34a',
  '#f59e0b',
  '#9333ea',
  '#0891b2',
];
export const PEN_WIDTHS = [2, 4, 8];

const TOOLS: readonly { tool: BoardTool; icon: IconName; label: string; key: string }[] = [
  { tool: 'select', icon: 'cursor-default-outline', label: 'Select and move', key: 'V' },
  { tool: 'pen', icon: 'pencil-outline', label: 'Pen', key: 'P' },
  { tool: 'highlighter', icon: 'marker', label: 'Highlighter', key: 'H' },
  { tool: 'eraser', icon: 'eraser', label: 'Eraser', key: 'E' },
  { tool: 'text', icon: 'format-text', label: 'Text', key: 'T' },
  { tool: 'note', icon: 'note-outline', label: 'Sticky note', key: 'N' },
  { tool: 'rect', icon: 'rectangle-outline', label: 'Rectangle', key: 'R' },
  { tool: 'ellipse', icon: 'ellipse-outline', label: 'Ellipse', key: 'O' },
  { tool: 'line', icon: 'minus', label: 'Line', key: 'L' },
  { tool: 'arrow', icon: 'arrow-top-right', label: 'Arrow', key: 'A' },
];

export interface BoardToolbarProps {
  readonly tool: BoardTool;
  readonly onTool: (tool: BoardTool) => void;
  readonly palette: readonly string[];
  readonly color: string;
  readonly onColor: (color: string) => void;
  readonly width: number;
  readonly onWidth: (width: number) => void;
  readonly fontSize: number;
  readonly onFontStep: (delta: number) => void;
  readonly canUndo: boolean;
  readonly onUndo: () => void;
  readonly canClear: boolean;
  readonly onClear: () => void;
  readonly hasSelection: boolean;
  readonly onDelete: () => void;
  readonly onAddFile?: () => void;
  readonly status: string;
}

function ToolButton({
  icon,
  label,
  active = false,
  disabled = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ hovered }: { hovered?: boolean; pressed: boolean }) => [
        styles.tool,
        hovered && !active && !disabled && styles.toolHover,
        active && styles.toolActive,
        disabled && styles.toolDisabled,
      ]}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      {...({ title: label } as object)}
    >
      <MaterialCommunityIcons name={icon} size={19} color={colors.text} />
    </Pressable>
  );
}

export function BoardToolbar({
  tool,
  onTool,
  palette,
  color,
  onColor,
  width,
  onWidth,
  fontSize,
  onFontStep,
  canUndo,
  onUndo,
  canClear,
  onClear,
  hasSelection,
  onDelete,
  onAddFile,
  status,
}: BoardToolbarProps) {
  return (
    <View style={styles.bar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
        <View style={styles.row}>
          {TOOLS.map((entry) => (
            <ToolButton
              key={entry.tool}
              icon={entry.icon}
              label={`${entry.label} (${entry.key})`}
              active={entry.tool === tool}
              onPress={() => onTool(entry.tool)}
            />
          ))}
          {onAddFile && (
            <ToolButton icon="image-plus" label="Add an image or file" onPress={onAddFile} />
          )}
          <View style={styles.divider} />
          {palette.map((entry) => (
            <Pressable
              key={entry}
              style={[
                styles.swatch,
                { backgroundColor: entry },
                entry === color && styles.swatchActive,
              ]}
              onPress={() => onColor(entry)}
              accessibilityRole="button"
              accessibilityLabel={`Colour ${entry}`}
              accessibilityState={{ selected: entry === color }}
            />
          ))}
          <View style={styles.divider} />
          {PEN_WIDTHS.map((entry) => (
            <Pressable
              key={entry}
              style={[styles.tool, entry === width && styles.toolActive]}
              onPress={() => onWidth(entry)}
              accessibilityRole="button"
              accessibilityLabel={`Line width ${entry}`}
              accessibilityState={{ selected: entry === width }}
            >
              <View style={[styles.penPreview, { height: entry, borderRadius: entry / 2 }]} />
            </Pressable>
          ))}
          <View style={styles.divider} />
          <ToolButton
            icon="format-font-size-decrease"
            label="Smaller text"
            onPress={() => onFontStep(-2)}
          />
          <Text style={styles.fontSize} accessibilityLabel="Text size">
            {Math.round(fontSize)}
          </Text>
          <ToolButton
            icon="format-font-size-increase"
            label="Larger text"
            onPress={() => onFontStep(2)}
          />
          <View style={styles.divider} />
          <ToolButton
            icon="undo"
            label="Undo my last change"
            disabled={!canUndo}
            onPress={onUndo}
          />
          <ToolButton
            icon="delete-outline"
            label="Delete selected"
            disabled={!hasSelection}
            onPress={onDelete}
          />
          <ToolButton
            icon="notification-clear-all"
            label="Clear whiteboard"
            disabled={!canClear}
            onPress={onClear}
          />
        </View>
      </ScrollView>
      <Text style={styles.status} numberOfLines={1}>
        {status}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.surface,
    paddingTop: 8,
    paddingBottom: 6,
    gap: 4,
  },
  scroll: {
    flexGrow: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  tool: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
  },
  toolHover: {
    backgroundColor: '#334155',
  },
  toolActive: {
    backgroundColor: colors.primary,
  },
  toolDisabled: {
    opacity: 0.4,
  },
  divider: {
    width: 1,
    height: 22,
    backgroundColor: '#334155',
    marginHorizontal: 2,
  },
  swatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#334155',
  },
  swatchActive: {
    borderColor: colors.text,
  },
  penPreview: {
    width: 18,
    backgroundColor: colors.text,
  },
  fontSize: {
    minWidth: 22,
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  status: {
    color: colors.textMuted,
    fontSize: 11,
    paddingHorizontal: 12,
  },
});
