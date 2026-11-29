import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Linking,
  Platform,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Svg, { Ellipse, Line, Path, Rect } from 'react-native-svg';
import type { FileAttachment } from '../../files/attachments';
import { pickBrowserFiles, uploadableFromBrowserFile } from '../../files/browser';
import { AttachmentError, type UploadableFile, type UploadProgress } from '../../files/upload';
import type { BoardFile, BoardItem, BoardMove, Stroke } from '../../signaling/events';
import { colors } from '../../theme';
import { previewSize } from '../../whiteboard/boardFiles';
import {
  boxFromPoints,
  clampBox,
  fitBoard,
  imageBox,
  isTextKind,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  NOTE_COLORS,
  strokesNear,
  textBox,
  type BoardBox,
  type BoardPage,
} from '../../whiteboard/boardItems';
import { isTextMime, pastedText, rememberBoardText } from '../../whiteboard/boardText';
import { BoardFilePreview } from './BoardFilePreview';
import { BoardItemView } from './BoardItemView';
import { BoardSurface, type BoardShortcut, type ClientPoint } from './BoardSurface';
import { BoardToolbar, INK_COLORS, type BoardTool } from './BoardToolbar';

export interface WhiteboardProps {
  strokes: Stroke[];
  boardFiles: BoardFile[];
  boardItems: BoardItem[];
  selfPeerId: string | null;
  onAddStroke: (stroke: Omit<Stroke, 'id' | 'peerId'>) => string;
  onRemoveStrokes: (strokeIds: string[]) => void;
  onAddBoardFile: (item: Omit<BoardFile, 'id' | 'peerId'>) => string | null;
  onRemoveBoardFiles: (ids: string[]) => void;
  onSaveItem: (item: Omit<BoardItem, 'id' | 'peerId'> & { id?: string }) => string | null;
  onMoveEntry: (move: BoardMove, announce?: boolean) => void;
  onUploadFile: (file: UploadableFile, onProgress: UploadProgress) => Promise<FileAttachment>;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

interface ShapeDraft {
  readonly from: Point;
  readonly to: Point;
}

const SHAPE_TOOLS: readonly BoardTool[] = ['rect', 'ellipse', 'line', 'arrow'];
const HIGHLIGHT_OPACITY = 0.35;
const ERASER_RADIUS = 10;
const ANNOUNCE_EVERY_MS = 45;
const MIN_DRAG = 0.012;
const PAGE_DOTS = {
  backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)',
  backgroundSize: '24px 24px',
} as object;

function toPath(points: number[], { width, height }: { width: number; height: number }): string {
  const segments: string[] = [];
  for (let index = 0; index < points.length; index += 2) {
    const command = index === 0 ? 'M' : 'L';
    segments.push(`${command}${points[index] * width} ${points[index + 1] * height}`);
  }
  return points.length === 2 ? `${segments[0]} l0.1 0` : segments.join(' ');
}

function openHref(href: string): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.open(href, '_blank', 'noopener,noreferrer');
    return;
  }
  void Linking.openURL(href);
}

function imageSize(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve(null),
    );
  });
}

function containsPoint(box: BoardBox, point: Point): boolean {
  return (
    point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h
  );
}

export function Whiteboard({
  strokes,
  boardFiles,
  boardItems,
  selfPeerId,
  onAddStroke,
  onRemoveStrokes,
  onAddBoardFile,
  onRemoveBoardFiles,
  onSaveItem,
  onMoveEntry,
  onUploadFile,
}: WhiteboardProps) {
  const [page, setPage] = useState<BoardPage>({ width: 1, height: 1, left: 0, top: 0 });
  const [tool, setTool] = useState<BoardTool>('pen');
  const [color, setColor] = useState(INK_COLORS[0]);
  const [noteColor, setNoteColor] = useState(NOTE_COLORS[0]);
  const [width, setWidth] = useState(3);
  const [fontSize, setFontSize] = useState(22);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<number[] | null>(null);
  const [shape, setShape] = useState<ShapeDraft | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draftRef = useRef<number[]>([]);
  const shapeRef = useRef<ShapeDraft | null>(null);
  const originRef = useRef<Point>({ x: 0, y: 0 });
  const pageRef = useRef<View>(null);
  const pageSize = useRef(page);
  pageSize.current = page;
  const erased = useRef(new Set<string>());
  const created = useRef<string[]>([]);
  const lastAnnounce = useRef(0);
  const cascade = useRef(0);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const itemsRef = useRef(boardItems);
  itemsRef.current = boardItems;
  const filesRef = useRef(boardFiles);
  filesRef.current = boardFiles;

  const selectedItem = boardItems.find((item) => item.id === selectedId) ?? null;
  const selectedFile = boardFiles.find((item) => item.id === selectedId) ?? null;
  const selecting = tool === 'select';

  useEffect(() => {
    if (selectedId && !selectedItem && !selectedFile) {
      setSelectedId(null);
    }
  }, [selectedId, selectedItem, selectedFile]);

  const boardPoint = useCallback((at: ClientPoint | null): Point => {
    const node = pageRef.current as unknown as HTMLElement | null;
    if (at && node && typeof node.getBoundingClientRect === 'function') {
      const rect = node.getBoundingClientRect();
      const x = (at.clientX - rect.left) / (rect.width || 1);
      const y = (at.clientY - rect.top) / (rect.height || 1);
      if (x >= 0 && x <= 1 && y >= 0 && y <= 1) {
        return { x, y };
      }
    }
    const step = (cascade.current % 6) * 0.03;
    cascade.current += 1;
    return { x: 0.4 + step, y: 0.35 + step };
  }, []);

  const remember = (id: string | null): void => {
    if (id) {
      created.current.push(id);
    }
  };

  const placeFiles = useCallback(
    async (files: UploadableFile[], at: ClientPoint | null) => {
      if (files.length === 0) {
        return;
      }
      const center = boardPoint(at);
      setBusy(true);
      setError(null);
      try {
        let last: string | null = null;
        for (const [index, file] of files.entries()) {
          const size = file.mimeType.startsWith('image/') ? await imageSize(file.uri) : null;
          const attachment = await onUploadFile(file, () => {});
          if (isTextMime(attachment.mimeType) && file.blob) {
            rememberBoardText(attachment.id, await file.blob.text());
          }
          const spot = { x: center.x + index * 0.03, y: center.y + index * 0.03 };
          const fallback = previewSize(attachment.mimeType);
          const box = size
            ? imageBox(size.width, size.height, spot)
            : clampBox(
                { x: spot.x - fallback.w / 2, y: spot.y - fallback.h / 2, ...fallback },
                0.06,
                0.06,
              );
          last = onAddBoardFile({ file: attachment, ...box });
          remember(last);
        }
        if (last) {
          setTool('select');
          setSelectedId(last);
        }
      } catch (cause) {
        setError(
          cause instanceof AttachmentError
            ? cause.message
            : 'The file could not be added to the board.',
        );
      } finally {
        setBusy(false);
      }
    },
    [boardPoint, onAddBoardFile, onUploadFile],
  );

  const placeText = useCallback(
    (raw: string, at: ClientPoint | null) => {
      const text = pastedText(raw);
      if (text === null) {
        return;
      }
      const { fontSize: fitted, ...box } = textBox(text, boardPoint(at));
      const id = onSaveItem({
        kind: 'text',
        ...box,
        color,
        text,
        fontSize: fitted,
        strokeWidth: width,
        flipX: false,
        flipY: false,
      });
      remember(id);
      setTool('select');
      setSelectedId(id);
    },
    [boardPoint, color, onSaveItem, width],
  );

  const pickFiles = useCallback(async () => {
    if (Platform.OS !== 'web') {
      return;
    }
    const picked = await pickBrowserFiles();
    await placeFiles(picked.map(uploadableFromBrowserFile), null);
  }, [placeFiles]);

  const removeEntries = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) {
        return;
      }
      created.current = created.current.filter((id) => !ids.includes(id));
      onRemoveBoardFiles(ids);
      setSelectedId((current) => (current && ids.includes(current) ? null : current));
      setEditingId((current) => (current && ids.includes(current) ? null : current));
    },
    [onRemoveBoardFiles],
  );

  const duplicate = useCallback(
    (item: BoardItem) => {
      const id = onSaveItem({
        ...item,
        id: undefined,
        ...clampBox({ x: item.x + 0.03, y: item.y + 0.03, w: item.w, h: item.h }),
      });
      remember(id);
      setSelectedId(id);
    },
    [onSaveItem],
  );

  const undo = useCallback(() => {
    const known = new Set([
      ...strokesRef.current.map((stroke) => stroke.id),
      ...itemsRef.current.map((item) => item.id),
      ...filesRef.current.map((item) => item.id),
    ]);
    while (created.current.length > 0) {
      const id = created.current.pop();
      if (id && known.has(id)) {
        removeEntries([id]);
        return;
      }
    }
    const own = strokesRef.current.filter((stroke) => stroke.peerId === selfPeerId);
    const last = own[own.length - 1];
    if (last) {
      removeEntries([last.id]);
    }
  }, [removeEntries, selfPeerId]);

  const changeBox = useCallback(
    (kind: BoardMove['kind'], id: string, box: BoardBox, final: boolean) => {
      const now = Date.now();
      const announce = final || now - lastAnnounce.current > ANNOUNCE_EVERY_MS;
      if (announce) {
        lastAnnounce.current = now;
      }
      onMoveEntry({ id, kind, x: box.x, y: box.y, w: box.w, h: box.h }, announce);
    },
    [onMoveEntry],
  );

  const restyle = (patch: Partial<Pick<BoardItem, 'color' | 'fontSize' | 'strokeWidth'>>): void => {
    if (selectedItem) {
      onSaveItem({ ...selectedItem, ...patch });
    }
  };

  const pickColor = (next: string): void => {
    if (selectedItem?.kind === 'note' || (!selectedItem && tool === 'note')) {
      setNoteColor(next);
    } else {
      setColor(next);
    }
    restyle({ color: next });
  };

  const pickWidth = (next: number): void => {
    setWidth(next);
    if (selectedItem && !isTextKind(selectedItem.kind)) {
      restyle({ strokeWidth: next });
    }
  };

  const stepFont = (delta: number): void => {
    const base = selectedItem && isTextKind(selectedItem.kind) ? selectedItem.fontSize : fontSize;
    const next = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(base + delta)));
    setFontSize(next);
    if (selectedItem && isTextKind(selectedItem.kind)) {
      restyle({ fontSize: next });
    }
  };

  const chooseTool = (next: BoardTool): void => {
    setTool(next);
    if (next !== 'select') {
      setSelectedId(null);
      setEditingId(null);
    }
  };

  const onShortcut = useCallback(
    (shortcut: BoardShortcut) => {
      if (shortcut === 'delete') {
        if (selectedId) {
          removeEntries([selectedId]);
        }
        return;
      }
      if (shortcut === 'escape') {
        setSelectedId(null);
        setEditingId(null);
        setTool('select');
        return;
      }
      if (shortcut === 'undo') {
        undo();
        return;
      }
      if (shortcut === 'duplicate') {
        const item = itemsRef.current.find((entry) => entry.id === selectedId);
        if (item) {
          duplicate(item);
        }
        return;
      }
      setTool(shortcut);
      if (shortcut !== 'select') {
        setSelectedId(null);
      }
    },
    [duplicate, removeEntries, selectedId, undo],
  );

  const pointOf = (event: GestureResponderEvent): Point => {
    const size = pageSize.current;
    return {
      x: Math.min(1, Math.max(0, (event.nativeEvent.pageX - originRef.current.x) / size.width)),
      y: Math.min(1, Math.max(0, (event.nativeEvent.pageY - originRef.current.y) / size.height)),
    };
  };

  const locate = (event: GestureResponderEvent): void => {
    const node = event.currentTarget as unknown as HTMLElement | null;
    if (node && typeof node.getBoundingClientRect === 'function') {
      const rect = node.getBoundingClientRect();
      const scrollX = typeof window !== 'undefined' ? window.scrollX : 0;
      const scrollY = typeof window !== 'undefined' ? window.scrollY : 0;
      originRef.current = { x: rect.left + scrollX, y: rect.top + scrollY };
    }
  };

  const erase = (point: Point): void => {
    const hit = strokesNear(strokesRef.current, point.x, point.y, pageSize.current, ERASER_RADIUS);
    const fresh = hit.filter((id) => !erased.current.has(id));
    if (fresh.length > 0) {
      fresh.forEach((id) => erased.current.add(id));
      onRemoveStrokes(fresh);
    }
  };

  const begin = (event: GestureResponderEvent): void => {
    locate(event);
    const point = pointOf(event);
    if (tool === 'select') {
      setSelectedId(null);
      setEditingId(null);
      return;
    }
    if (tool === 'pen' || tool === 'highlighter') {
      draftRef.current = [point.x, point.y];
      setDraft(draftRef.current);
      return;
    }
    if (tool === 'eraser') {
      erased.current = new Set();
      erase(point);
      if (erased.current.size === 0) {
        const entry = [...filesRef.current, ...itemsRef.current]
          .reverse()
          .find((candidate) => containsPoint(candidate, point));
        if (entry) {
          removeEntries([entry.id]);
        }
      }
      return;
    }
    shapeRef.current = { from: point, to: point };
    setShape(shapeRef.current);
  };

  const extend = (event: GestureResponderEvent): void => {
    const point = pointOf(event);
    if (tool === 'pen' || tool === 'highlighter') {
      draftRef.current = [...draftRef.current, point.x, point.y];
      setDraft(draftRef.current);
      return;
    }
    if (tool === 'eraser') {
      erase(point);
      return;
    }
    if (shapeRef.current) {
      shapeRef.current = { from: shapeRef.current.from, to: point };
      setShape(shapeRef.current);
    }
  };

  const finish = (): void => {
    if (tool === 'pen' || tool === 'highlighter') {
      if (draftRef.current.length >= 2) {
        remember(
          onAddStroke(
            tool === 'highlighter'
              ? {
                  color,
                  width: Math.max(14, width * 4),
                  points: draftRef.current,
                  opacity: HIGHLIGHT_OPACITY,
                }
              : { color, width, points: draftRef.current },
          ),
        );
      }
      draftRef.current = [];
      setDraft(null);
      return;
    }
    const drawn = shapeRef.current;
    shapeRef.current = null;
    setShape(null);
    if (!drawn || tool === 'eraser' || tool === 'select') {
      return;
    }
    const { from, to } = drawn;
    const dragged = Math.hypot(to.x - from.x, to.y - from.y) >= MIN_DRAG;
    let id: string | null;
    if (tool === 'text' || tool === 'note') {
      const note = tool === 'note';
      const box = dragged
        ? boxFromPoints(from.x, from.y, to.x, to.y)
        : clampBox({ x: from.x, y: from.y, w: note ? 0.18 : 0.26, h: note ? 0.22 : 0.06 });
      id = onSaveItem({
        kind: tool,
        x: box.x,
        y: box.y,
        w: Math.max(box.w, 0.08),
        h: Math.max(box.h, note ? 0.1 : 0.05),
        color: note ? noteColor : color,
        text: '',
        fontSize: note ? Math.min(fontSize, 20) : fontSize,
        strokeWidth: width,
        flipX: false,
        flipY: false,
      });
      setEditingId(id);
    } else {
      const line = tool === 'line' || tool === 'arrow';
      const end = dragged ? to : { x: from.x + 0.16, y: from.y + (line ? 0 : 0.18) };
      id = onSaveItem({
        kind: tool,
        ...boxFromPoints(from.x, from.y, Math.min(1, end.x), Math.min(1, end.y)),
        color,
        text: '',
        fontSize,
        strokeWidth: width,
      });
    }
    remember(id);
    setTool('select');
    setSelectedId(id);
  };

  const empty = strokes.length === 0 && boardFiles.length === 0 && boardItems.length === 0;
  const palette =
    selectedItem?.kind === 'note' || (!selectedItem && tool === 'note') ? NOTE_COLORS : INK_COLORS;
  const activeColor = selectedItem ? selectedItem.color : tool === 'note' ? noteColor : color;

  const capture = (
    <View
      key={selecting ? 'under' : 'over'}
      style={[styles.layer, Platform.OS === 'web' && !selecting ? styles.crosshair : null]}
      accessibilityLabel="Drawing area"
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={begin}
      onResponderMove={extend}
      onResponderRelease={finish}
      onResponderTerminate={finish}
    />
  );

  const preview = shape ? boxFromPoints(shape.from.x, shape.from.y, shape.to.x, shape.to.y) : null;

  return (
    <View style={styles.container}>
      <BoardToolbar
        tool={tool}
        onTool={chooseTool}
        palette={palette}
        color={activeColor}
        onColor={pickColor}
        width={selectedItem && !isTextKind(selectedItem.kind) ? selectedItem.strokeWidth : width}
        onWidth={pickWidth}
        fontSize={selectedItem && isTextKind(selectedItem.kind) ? selectedItem.fontSize : fontSize}
        onFontStep={stepFont}
        canUndo={!empty}
        onUndo={undo}
        canClear={!empty}
        onClear={() =>
          removeEntries([
            ...strokes.map((stroke) => stroke.id),
            ...boardFiles.map((item) => item.id),
            ...boardItems.map((item) => item.id),
          ])
        }
        hasSelection={selectedId !== null}
        onDelete={() => selectedId && removeEntries([selectedId])}
        onAddFile={Platform.OS === 'web' ? () => void pickFiles() : undefined}
        status={busy ? 'Adding file…' : 'Paste or drop text, images, PDFs and files'}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <BoardSurface onFiles={placeFiles} onText={placeText} onShortcut={onShortcut} disabled={busy}>
        <View
          style={styles.canvas}
          onLayout={({ nativeEvent: { layout } }) =>
            setPage(fitBoard({ width: layout.width - 16, height: layout.height - 16 }))
          }
        >
          <View
            ref={pageRef}
            style={[
              styles.page,
              { left: page.left + 8, top: page.top + 8, width: page.width, height: page.height },
              Platform.OS === 'web' ? PAGE_DOTS : null,
            ]}
            onLayout={() =>
              pageRef.current?.measureInWindow((x, y) => {
                originRef.current = { x, y };
              })
            }
          >
            {selecting && capture}
            {boardFiles.map((item) => (
              <BoardFilePreview
                key={item.id}
                item={item}
                page={page}
                selected={item.id === selectedId}
                interactive={selecting}
                frozen={dragging}
                onSelect={setSelectedId}
                onChange={(id, box, final) => changeBox('file', id, box, final)}
                onOpen={openHref}
                onRemove={(id) => removeEntries([id])}
                onDragState={setDragging}
              />
            ))}
            {boardItems.map((item) => (
              <BoardItemView
                key={item.id}
                item={item}
                page={page}
                selected={item.id === selectedId}
                editing={item.id === editingId}
                interactive={selecting}
                onSelect={setSelectedId}
                onEdit={setEditingId}
                onChange={(id, box, final) => changeBox('item', id, box, final)}
                onText={(target, text) => onSaveItem({ ...target, text })}
                onDuplicate={duplicate}
                onRemove={(id) => removeEntries([id])}
              />
            ))}
            <View style={styles.layer} pointerEvents="none">
              <Svg width="100%" height="100%">
                {strokes.map((stroke) => (
                  <Path
                    key={stroke.id}
                    d={toPath(stroke.points, page)}
                    stroke={stroke.color}
                    strokeWidth={stroke.width}
                    strokeOpacity={stroke.opacity ?? 1}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                ))}
                {draft && (
                  <Path
                    d={toPath(draft, page)}
                    stroke={color}
                    strokeWidth={tool === 'highlighter' ? Math.max(14, width * 4) : width}
                    strokeOpacity={tool === 'highlighter' ? HIGHLIGHT_OPACITY : 1}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                )}
                {preview && shape && tool === 'ellipse' && (
                  <Ellipse
                    cx={(preview.x + preview.w / 2) * page.width}
                    cy={(preview.y + preview.h / 2) * page.height}
                    rx={(preview.w / 2) * page.width}
                    ry={(preview.h / 2) * page.height}
                    stroke={color}
                    strokeWidth={width}
                    fill="none"
                  />
                )}
                {preview && shape && (tool === 'line' || tool === 'arrow') && (
                  <Line
                    x1={shape.from.x * page.width}
                    y1={shape.from.y * page.height}
                    x2={shape.to.x * page.width}
                    y2={shape.to.y * page.height}
                    stroke={color}
                    strokeWidth={width}
                    strokeLinecap="round"
                  />
                )}
                {preview && shape && !SHAPE_TOOLS.slice(1).includes(tool) && (
                  <Rect
                    x={preview.x * page.width}
                    y={preview.y * page.height}
                    width={preview.w * page.width}
                    height={preview.h * page.height}
                    rx={6}
                    stroke={tool === 'rect' ? color : colors.primary}
                    strokeWidth={tool === 'rect' ? width : 1.5}
                    strokeDasharray={tool === 'rect' ? undefined : '6 4'}
                    fill="none"
                  />
                )}
              </Svg>
            </View>
            {!selecting && capture}
            {empty && !draft && !shape && (
              <View style={styles.emptyHint} pointerEvents="none">
                <Text style={styles.emptyTitle}>Shared whiteboard</Text>
                <Text style={styles.emptyText}>
                  Draw, add text, sticky notes and shapes, or paste an image, a PDF or any text.
                  Everyone in the call sees it live.
                </Text>
              </View>
            )}
          </View>
        </View>
      </BoardSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    margin: 6,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#cbd5e1',
  },
  error: {
    color: colors.danger,
    fontSize: 12,
    paddingHorizontal: 12,
    paddingBottom: 6,
    backgroundColor: colors.surface,
  },
  canvas: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  page: {
    position: 'absolute',
    borderRadius: 8,
    backgroundColor: '#ffffff',
  },
  layer: {
    ...StyleSheet.absoluteFillObject,
  },
  crosshair: {
    cursor: 'crosshair',
  } as object,
  emptyHint: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 24,
  },
  emptyTitle: {
    color: '#475569',
    fontSize: 18,
    fontWeight: '700',
  },
  emptyText: {
    color: '#64748b',
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 420,
  },
});
