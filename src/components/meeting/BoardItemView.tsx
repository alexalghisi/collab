import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput } from 'react-native';
import Svg, { Ellipse, Line, Polygon, Rect } from 'react-native-svg';
import type { BoardItem } from '../../signaling/events';
import {
  BOARD_UNITS,
  isTextKind,
  type BoardBox,
  type BoardSize,
} from '../../whiteboard/boardItems';
import { BoardFrame, FrameAction } from './BoardFrame';

export interface BoardItemViewProps {
  readonly item: BoardItem;
  readonly page: BoardSize;
  readonly selected: boolean;
  readonly editing: boolean;
  readonly interactive: boolean;
  readonly onSelect: (id: string) => void;
  readonly onEdit: (id: string | null) => void;
  readonly onChange: (id: string, box: BoardBox, final: boolean) => void;
  readonly onText: (item: BoardItem, text: string) => void;
  readonly onDuplicate: (item: BoardItem) => void;
  readonly onRemove: (id: string) => void;
}

const ITEM_LABELS: Record<BoardItem['kind'], string> = {
  text: 'Text',
  note: 'Sticky note',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  line: 'Line',
  arrow: 'Arrow',
};

const NOTE_INK = '#111827';
const SAVE_DELAY_MS = 250;

function arrowHead(ax: number, ay: number, bx: number, by: number, size: number): string {
  const angle = Math.atan2(by - ay, bx - ax);
  const spread = Math.PI / 7;
  const left = `${bx - size * Math.cos(angle - spread)},${by - size * Math.sin(angle - spread)}`;
  const right = `${bx - size * Math.cos(angle + spread)},${by - size * Math.sin(angle + spread)}`;
  return `${bx},${by} ${left} ${right}`;
}

function Shape({ item, width, height }: { item: BoardItem; width: number; height: number }) {
  const stroke = item.strokeWidth;
  const inset = stroke / 2;
  if (item.kind === 'rect') {
    return (
      <Svg width={width} height={height}>
        <Rect
          x={inset}
          y={inset}
          width={Math.max(1, width - stroke)}
          height={Math.max(1, height - stroke)}
          rx={6}
          stroke={item.color}
          strokeWidth={stroke}
          fill="none"
        />
      </Svg>
    );
  }
  if (item.kind === 'ellipse') {
    return (
      <Svg width={width} height={height}>
        <Ellipse
          cx={width / 2}
          cy={height / 2}
          rx={Math.max(1, width / 2 - inset)}
          ry={Math.max(1, height / 2 - inset)}
          stroke={item.color}
          strokeWidth={stroke}
          fill="none"
        />
      </Svg>
    );
  }
  const ax = item.flipX ? width : 0;
  const ay = item.flipY ? height : 0;
  const bx = item.flipX ? 0 : width;
  const by = item.flipY ? 0 : height;
  return (
    <Svg width={width} height={height} style={styles.overflow}>
      <Line
        x1={ax}
        y1={ay}
        x2={bx}
        y2={by}
        stroke={item.color}
        strokeWidth={stroke}
        strokeLinecap="round"
      />
      {item.kind === 'arrow' && (
        <Polygon points={arrowHead(ax, ay, bx, by, 10 + stroke * 2.5)} fill={item.color} />
      )}
    </Svg>
  );
}

export function BoardItemView({
  item,
  page,
  selected,
  editing,
  interactive,
  onSelect,
  onEdit,
  onChange,
  onText,
  onDuplicate,
  onRemove,
}: BoardItemViewProps) {
  const textual = isTextKind(item.kind);
  const [draft, setDraft] = useState(item.text);
  const [contentHeight, setContentHeight] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);
  const itemRef = useRef(item);
  itemRef.current = item;

  useEffect(() => {
    if (!editing) {
      setDraft(item.text);
    }
  }, [editing, item.text]);

  const flush = (): void => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (pending.current !== null) {
      onText(itemRef.current, pending.current);
      pending.current = null;
    }
  };

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const type = (value: string): void => {
    setDraft(value);
    pending.current = value;
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  };

  const width = item.w * page.width;
  const height = item.h * page.height;
  const fontSize = Math.max(6, (item.fontSize * page.width) / BOARD_UNITS);
  const ink = item.kind === 'note' ? NOTE_INK : item.color;
  const textStyle = [styles.text, { fontSize, lineHeight: fontSize * 1.35, color: ink }];

  return (
    <BoardFrame
      box={item}
      page={page}
      label={ITEM_LABELS[item.kind]}
      selected={selected}
      interactive={interactive}
      dragBody={!editing}
      autoHeight={textual}
      minW={textual ? 0.06 : 0.004}
      minH={textual ? 0.03 : 0.004}
      style={item.kind === 'note' ? [styles.note, { backgroundColor: item.color }] : undefined}
      onSelect={() => onSelect(item.id)}
      onOpen={textual ? () => onEdit(item.id) : undefined}
      onChange={(box, final) => onChange(item.id, box, final)}
      onRemove={() => onRemove(item.id)}
      actions={
        <>
          {textual && !editing && (
            <FrameAction icon="pencil" label="Edit text" onPress={() => onEdit(item.id)} />
          )}
          <FrameAction
            icon="content-duplicate"
            label={`Duplicate ${ITEM_LABELS[item.kind]}`}
            onPress={() => onDuplicate(item)}
          />
        </>
      }
    >
      {textual ? (
        editing ? (
          <TextInput
            style={[
              textStyle,
              styles.input,
              { minHeight: Math.max(height - 4, contentHeight) },
              Platform.OS === 'web'
                ? ({ outlineStyle: 'none', userSelect: 'text' } as object)
                : null,
            ]}
            value={draft}
            onChangeText={type}
            onContentSizeChange={(event) => setContentHeight(event.nativeEvent.contentSize.height)}
            onBlur={() => {
              if (draft.trim() === '') {
                pending.current = null;
                flush();
                onEdit(null);
                onRemove(item.id);
                return;
              }
              flush();
              onEdit(null);
            }}
            multiline
            autoFocus
            placeholder="Type here"
            placeholderTextColor="#94a3b8"
            textAlignVertical="top"
            accessibilityLabel={`${ITEM_LABELS[item.kind]} text`}
          />
        ) : (
          <Text style={[textStyle, styles.padded, item.text === '' && styles.placeholder]}>
            {item.text === '' ? 'Double-click to type' : item.text}
          </Text>
        )
      ) : (
        <Shape item={item} width={Math.max(1, width - 3)} height={Math.max(1, height - 3)} />
      )}
    </BoardFrame>
  );
}

const styles = StyleSheet.create({
  overflow: {
    overflow: 'visible',
  },
  note: {
    borderRadius: 6,
    shadowColor: '#0f172a',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  text: {
    fontWeight: '500',
  },
  padded: {
    padding: 8,
  },
  input: {
    padding: 8,
    width: '100%',
  },
  placeholder: {
    color: '#94a3b8',
  },
});
