import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { CodeRun } from '../../hooks/useCollabSession';
import { storage } from '../../meeting/storage';
import { colors } from '../../theme';
import { CodeOutput } from './CodeOutput';
import {
  clampConsoleInputWidth,
  CONSOLE_INPUT_WIDTH_KEY,
  consoleIsStacked,
  readStoredSize,
} from './panelSizes';
import { ResizeHandle } from './ResizeHandle';

export interface CodeConsoleProps {
  readonly runs: CodeRun[];
  readonly stdin: string;
  readonly onStdinChange: (stdin: string) => void;
  readonly height: number;
  readonly fontSize: number;
}

type Pane = 'input' | 'output';

export function CodeConsole({ runs, stdin, onStdinChange, height, fontSize }: CodeConsoleProps) {
  const [width, setWidth] = useState(0);
  const [inputWidth, setInputWidth] = useState<number | null>(() =>
    readStoredSize(storage.read(CONSOLE_INPUT_WIDTH_KEY)),
  );
  const [pane, setPane] = useState<Pane>('input');
  const [clearedRunId, setClearedRunId] = useState<string | null>(null);
  const widthRef = useRef(0);
  widthRef.current = width;

  const latest = runs.at(-1);
  const shown = latest && latest.runId !== clearedRunId ? runs : [];
  const stacked = consoleIsStacked(width);
  const inputPane = clampConsoleInputWidth(inputWidth, width);
  const latestRunId = latest?.runId ?? null;

  useEffect(() => {
    if (latestRunId) {
      setPane('output');
    }
  }, [latestRunId]);

  const input = (
    <View style={[styles.pane, stacked ? styles.grow : { width: inputPane }]}>
      {!stacked && (
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={1}>
            Input (stdin)
          </Text>
        </View>
      )}
      <TextInput
        style={[
          styles.stdin,
          { fontSize, lineHeight: Math.round(fontSize * 1.45) },
          Platform.OS === 'web' ? ({ outlineStyle: 'none', resize: 'none' } as object) : null,
        ]}
        value={stdin}
        onChangeText={onStdinChange}
        placeholder="Type or paste the input here, one value per line"
        placeholderTextColor={colors.textSubtle}
        multiline
        textAlignVertical="top"
        accessibilityLabel="Standard input"
      />
    </View>
  );

  const output = (
    <CodeOutput
      runs={shown}
      fill
      fontSize={fontSize}
      onClear={latest && shown.length > 0 ? () => setClearedRunId(latest.runId) : undefined}
    />
  );

  return (
    <View
      style={[styles.console, { height }]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {stacked && (
        <View style={styles.tabs} accessibilityRole="tablist">
          {(['input', 'output'] as const).map((entry) => (
            <Pressable
              key={entry}
              style={[styles.tab, pane === entry && styles.tabActive]}
              onPress={() => setPane(entry)}
              accessibilityRole="tab"
              accessibilityState={{ selected: pane === entry }}
              accessibilityLabel={entry === 'input' ? 'Input' : 'Output'}
            >
              <Text style={styles.tabText}>{entry === 'input' ? 'Input' : 'Output'}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {stacked ? (
        <View style={styles.row}>{pane === 'input' ? input : output}</View>
      ) : (
        <View style={styles.row}>
          {input}
          <ResizeHandle
            axis="x"
            label="Resize input and output"
            onDrag={(delta) =>
              setInputWidth((current) =>
                clampConsoleInputWidth(
                  clampConsoleInputWidth(current, widthRef.current) + delta,
                  widthRef.current,
                ),
              )
            }
            onEnd={() => {
              if (inputWidth !== null) {
                storage.write(CONSOLE_INPUT_WIDTH_KEY, String(inputWidth));
              }
            }}
          />
          {output}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  console: {
    flexShrink: 0,
    backgroundColor: colors.surface,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 0,
  },
  pane: {
    minWidth: 0,
    minHeight: 0,
    backgroundColor: colors.surface,
  },
  grow: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  stdin: {
    flex: 1,
    color: colors.text,
    fontFamily: 'monospace',
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  tabs: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tab: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    backgroundColor: colors.surfaceRaised,
  },
  tabActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
});
