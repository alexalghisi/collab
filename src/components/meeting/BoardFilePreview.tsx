import { createElement, useEffect, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatBytes } from '../../files/attachments';
import { attachmentHref } from '../../files/urls';
import type { BoardFile } from '../../signaling/events';
import { colors } from '../../theme';
import type { BoardBox, BoardSize } from '../../whiteboard/boardItems';
import { isTextMime, loadBoardText } from '../../whiteboard/boardText';
import { BoardFrame, FrameAction } from './BoardFrame';

export interface BoardFilePreviewProps {
  readonly item: BoardFile;
  readonly page: BoardSize;
  readonly selected: boolean;
  readonly interactive: boolean;
  readonly frozen: boolean;
  readonly onSelect: (id: string) => void;
  readonly onChange: (id: string, box: BoardBox, final: boolean) => void;
  readonly onOpen: (href: string) => void;
  readonly onRemove: (id: string) => void;
  readonly onDragState: (dragging: boolean) => void;
}

function FileCard({ name }: { name: string }) {
  return (
    <View style={styles.card}>
      <Ionicons name="document-outline" size={28} color={colors.textMuted} />
      <Text style={styles.name} numberOfLines={2}>
        {name}
      </Text>
    </View>
  );
}

function TextPreview({ id, href, name }: { id: string; href: string; name: string }) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    loadBoardText(id, href)
      .then((loaded) => {
        if (active) {
          setText(loaded);
        }
      })
      .catch(() => {
        if (active) {
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [id, href]);

  if (failed) {
    return <FileCard name={name} />;
  }
  return (
    <ScrollView style={styles.note} contentContainerStyle={styles.noteContent}>
      <Text style={styles.noteText} selectable>
        {text ?? 'Loading…'}
      </Text>
    </ScrollView>
  );
}

function MediaPreview({
  id,
  mimeType,
  href,
  name,
  frozen,
}: {
  id: string;
  mimeType: string;
  href: string;
  name: string;
  frozen: boolean;
}) {
  const pointerEvents = frozen ? 'none' : 'auto';
  if (isTextMime(mimeType)) {
    return <TextPreview id={id} href={href} name={name} />;
  }
  if (mimeType.startsWith('image/')) {
    return <Image source={{ uri: href }} style={styles.media} resizeMode="contain" />;
  }
  if (Platform.OS === 'web' && mimeType === 'application/pdf') {
    return createElement('iframe', {
      src: href,
      title: name,
      style: { flex: 1, width: '100%', border: 'none', background: '#fff', pointerEvents },
    });
  }
  if (Platform.OS === 'web' && mimeType.startsWith('video/')) {
    return createElement('video', {
      src: href,
      controls: true,
      style: {
        flex: 1,
        minHeight: 0,
        width: '100%',
        objectFit: 'contain',
        background: '#000',
        pointerEvents,
      },
    });
  }
  if (Platform.OS === 'web' && mimeType.startsWith('audio/')) {
    return createElement('audio', {
      src: href,
      controls: true,
      style: { width: '100%', pointerEvents },
    });
  }
  return <FileCard name={name} />;
}

export function BoardFilePreview({
  item,
  page,
  selected,
  interactive,
  frozen,
  onSelect,
  onChange,
  onOpen,
  onRemove,
  onDragState,
}: BoardFilePreviewProps) {
  const href = attachmentHref(item.file.url);
  const image = item.file.mimeType.startsWith('image/');

  return (
    <BoardFrame
      box={item}
      page={page}
      label={item.file.name}
      selected={selected}
      interactive={interactive}
      dragBody={image}
      lockAspect={image}
      minW={0.06}
      minH={0.06}
      style={image ? undefined : styles.card3d}
      onSelect={() => onSelect(item.id)}
      onOpen={() => onOpen(href)}
      onChange={(box, final) => onChange(item.id, box, final)}
      onRemove={() => onRemove(item.id)}
      onDragState={onDragState}
      actions={
        <FrameAction
          icon="open-in-new"
          label={`Open ${item.file.name}`}
          onPress={() => onOpen(href)}
        />
      }
      header={
        image ? undefined : (
          <View style={styles.header}>
            <Ionicons name="reorder-two" size={16} color={colors.textMuted} />
            <Text style={styles.meta} numberOfLines={1}>
              {item.file.name} · {formatBytes(item.file.size)}
            </Text>
          </View>
        )
      }
    >
      <MediaPreview
        id={item.file.id}
        mimeType={item.file.mimeType}
        href={href}
        name={item.file.name}
        frozen={frozen || !interactive}
      />
    </BoardFrame>
  );
}

const styles = StyleSheet.create({
  card3d: {
    overflow: 'visible',
    backgroundColor: colors.surface,
    borderRadius: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    backgroundColor: colors.surfaceRaised,
    ...(Platform.OS === 'web' ? ({ cursor: 'grab' } as object) : null),
  },
  media: {
    flex: 1,
    width: '100%',
  },
  note: {
    flex: 1,
    backgroundColor: '#fffbeb',
  },
  noteContent: {
    padding: 10,
  },
  noteText: {
    color: '#111827',
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Platform.select({
      web: 'ui-monospace, Menlo, Consolas, monospace',
      default: 'monospace',
    }),
  },
  card: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 10,
    backgroundColor: colors.surfaceRaised,
  },
  name: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  meta: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 11,
  },
});
