import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CodeRun } from '../../hooks/useCollabSession';
import { LANGUAGE_LABELS } from '../../code/languages';
import { colors } from '../../theme';

export interface CodeOutputProps {
  runs: CodeRun[];
  fill?: boolean;
  fontSize?: number;
  onClear?: () => void;
}

function statusOf(run: CodeRun): { text: string; color: string } {
  if (run.running) {
    return { text: 'running', color: colors.textMuted };
  }
  if (run.error) {
    return { text: run.error, color: colors.danger };
  }
  if (run.timedOut) {
    return { text: 'timed out', color: colors.warning };
  }
  return run.exitCode === 0
    ? { text: 'finished', color: colors.success }
    : { text: `exit ${run.exitCode}`, color: colors.warning };
}

export function CodeOutput({ runs, fill = false, fontSize = 12, onClear }: CodeOutputProps) {
  const run = runs.at(-1);
  if (!run) {
    return (
      <View style={[styles.empty, fill && styles.fill]}>
        {fill && <Text style={styles.title}>Output</Text>}
        <Text style={styles.emptyText}>Output from Run appears here for everyone.</Text>
      </View>
    );
  }

  const status = statusOf(run);
  const mono = { fontSize, lineHeight: Math.round(fontSize * 1.45) };
  const body = (
    <>
      <Text style={styles.streamLabel}>input</Text>
      <Text style={[styles.stdout, mono]} selectable>
        {run.stdin === '' ? '(none)' : run.stdin}
      </Text>
      {fill && <Text style={styles.streamLabel}>output</Text>}
      {run.stdout !== '' && (
        <Text style={[styles.stdout, mono]} selectable>
          {run.stdout}
        </Text>
      )}
      {run.stderr !== '' && (
        <Text style={[styles.stderr, mono]} selectable>
          {run.stderr}
        </Text>
      )}
      {run.files.length > 0 && (
        <Text style={[styles.files, mono]}>
          wrote {run.files.map((file) => file.name).join(', ')}
        </Text>
      )}
    </>
  );

  return (
    <View style={fill ? styles.fill : styles.console}>
      <View style={[styles.header, fill && styles.headerFill]}>
        {fill && <Text style={styles.title}>Output</Text>}
        <Text style={styles.author} numberOfLines={1}>
          {run.byDisplayName} · {LANGUAGE_LABELS[run.language]}
        </Text>
        {run.running && <ActivityIndicator size="small" color={colors.textMuted} />}
        <Text style={[styles.status, { color: status.color }]} numberOfLines={1}>
          {status.text}
        </Text>
        {onClear && (
          <Pressable
            style={styles.clear}
            onPress={onClear}
            accessibilityRole="button"
            accessibilityLabel="Clear output"
          >
            <Ionicons name="trash-outline" size={15} color={colors.textMuted} />
          </Pressable>
        )}
      </View>
      {fill ? (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    padding: 12,
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  emptyText: {
    color: colors.textSubtle,
    fontSize: 12,
  },
  fill: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    backgroundColor: colors.surface,
  },
  console: {
    flexShrink: 0,
    minHeight: 88,
    maxHeight: 220,
    overflow: 'scroll',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    padding: 12,
    gap: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerFill: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  author: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  status: {
    flexShrink: 1,
    fontSize: 12,
  },
  clear: {
    marginLeft: 'auto',
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 12,
    gap: 4,
  },
  streamLabel: {
    color: colors.textSubtle,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
  },
  stdout: {
    color: colors.text,
    fontFamily: 'monospace',
  },
  stderr: {
    color: colors.danger,
    fontFamily: 'monospace',
  },
  files: {
    color: colors.success,
    fontFamily: 'monospace',
  },
});
