import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Editor, { type OnMount } from '@monaco-editor/react';
import { bindEditorRun, rememberRunLanguage } from '../../code/editorRun';
import { applyFormattedCode } from '../../code/formatSource';
import { registerPseudocode } from '../../code/pseudocodeMonaco';
import {
  createCommentProvider,
  MONACO_COMMENT_LANGUAGES,
  type CommentContext,
} from '../../code/commentCompletions';
import type { CommentProblem } from '../../code/commentSuggest';
import { SIGNALING_URL } from '../../signaling/config';
import type { CodeLanguage } from '../../code/languages';
import type { CodePresence, SharedCodeDocument } from '../../code/SharedCodeDocument';
import {
  MonacoTextBinding,
  decorationsFor,
  type DecorationsCollection,
  type EditorApi,
  type MonacoApi,
} from '../../code/monacoBinding';
import { cursorClass, remoteCursorCss } from '../../code/remoteCursorStyle';
import type { CodeRun } from '../../hooks/useCollabSession';
import type { WorkspaceFile } from '../../code/workspaceFiles';
import { storage } from '../../meeting/storage';
import { colors } from '../../theme';
import { clampEditorFont } from './callLayout';
import { attachEditorZoom, type ZoomTarget } from './editorZoom';
import { CodeControls } from './CodeControls';
import { CodeFileManager, CODE_MAIN_FILE } from './CodeFileManager';
import { CodeConsole } from './CodeConsole';
import { clampConsoleHeight, CONSOLE_HEIGHT_KEY, readStoredSize } from './panelSizes';
import { ResizeHandle } from './ResizeHandle';

export interface CodePanelProps {
  document: SharedCodeDocument;
  runs: CodeRun[];
  files: WorkspaceFile[];
  selfPeerId: string | null;
  onRun: (stdin: string, files: WorkspaceFile[], source?: string, language?: CodeLanguage) => void;
  onFilesChange: (files: WorkspaceFile[]) => void;
  /** Example input for the problem loaded into the editor. */
  stdinSeed?: { readonly token: number; readonly value: string } | null;
  /** The problem on screen, so AI comment suggestions know what the code is for. */
  problem?: CommentProblem | null;
}

const STYLE_ELEMENT_ID = 'collab-remote-cursors';

function ensureCursorStyles(editors: CodePresence[]): void {
  const sheet =
    document.getElementById(STYLE_ELEMENT_ID) ??
    document.head.appendChild(
      Object.assign(document.createElement('style'), { id: STYLE_ELEMENT_ID }),
    );
  sheet.textContent = remoteCursorCss(editors);
}

/** Below this the file list opens on demand, so an old laptop keeps its width for code. */
// Below this the file list folds into its toggle so a laptop keeps the editor wide.
const NARROW_EDITOR_WIDTH = 900;

/** The shared editor: Monaco bound to the room's document, cursors and all. */
export function CodePanel({
  document: shared,
  runs,
  files,
  selfPeerId,
  onRun,
  onFilesChange,
  stdinSeed,
  problem = null,
}: CodePanelProps) {
  const [language, setLanguage] = useState<CodeLanguage>(shared.language);
  const languageRef = useRef<CodeLanguage>(shared.language);
  languageRef.current = language;
  const [editors, setEditors] = useState<CodePresence[]>(shared.presence());
  const [stdin, setStdin] = useState(() => shared.stdin.toString() || stdinSeed?.value || '');
  const [selected, setSelected] = useState(CODE_MAIN_FILE);
  const [fontSize, setFontSize] = useState(16);
  const [bodyWidth, setBodyWidth] = useState(Number.POSITIVE_INFINITY);
  const [filesOpen, setFilesOpen] = useState(false);
  const [panelHeight, setPanelHeight] = useState(0);
  const [consoleSize, setConsoleSize] = useState<number | null>(() =>
    readStoredSize(storage.read(CONSOLE_HEIGHT_KEY)),
  );
  const panelHeightRef = useRef(0);
  panelHeightRef.current = panelHeight;
  const consoleHeight = clampConsoleHeight(consoleSize, panelHeight);
  // A narrow editor keeps its width for code; the file list opens on demand.
  const narrow = bodyWidth < NARROW_EDITOR_WIDTH;

  const fontSizeRef = useRef(16);
  const commentContext = useRef<CommentContext>({ language, problem });
  commentContext.current = { language, problem };
  const commentProviders = useRef<{ dispose(): void }[]>([]);
  const editorHost = useRef<View>(null);
  const bindingRef = useRef<MonacoTextBinding | null>(null);
  const decorationsRef = useRef<DecorationsCollection | null>(null);
  const editorRef = useRef<EditorApi | null>(null);
  const monacoRef = useRef<MonacoApi | null>(null);

  const running = runs.some((run) => run.running && run.byPeerId === selfPeerId);
  const openFile = files.find((file) => file.name === selected) ?? null;
  const showFiles = !narrow || filesOpen || openFile !== null;

  const editFile = (content: string): void => {
    if (!openFile) {
      return;
    }
    onFilesChange(files.map((file) => (file.name === openFile.name ? { ...file, content } : file)));
  };

  const paintCursors = useCallback(() => {
    const next = shared.presence();
    setEditors(next);
    if (typeof document === 'undefined') {
      return;
    }
    ensureCursorStyles(next);
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const model = editor?.getModel();
    if (editor && monaco && model) {
      decorationsRef.current?.set(decorationsFor(next, model, monaco, cursorClass));
    }
  }, [shared]);

  useEffect(
    () =>
      shared.onChange(() => {
        languageRef.current = shared.language;
        rememberRunLanguage(shared.language);
        setLanguage(shared.language);
        setStdin(shared.stdin.toString());
        paintCursors();
      }),
    [shared, paintCursors],
  );
  useEffect(() => shared.onPresence(paintCursors), [shared, paintCursors]);
  useEffect(() => {
    languageRef.current = shared.language;
    rememberRunLanguage(shared.language);
    bindEditorRun({
      language: () => languageRef.current,
      source: () => editorRef.current?.getModel()?.getValue() ?? shared.text.toString(),
    });
    return () => bindEditorRun(null);
  }, [shared]);
  useEffect(
    () => () => {
      bindingRef.current?.destroy();
      commentProviders.current.forEach((provider) => provider.dispose());
    },
    [],
  );
  useEffect(() => {
    if (stdinSeed) {
      shared.replaceStdin(stdinSeed.value);
    }
  }, [stdinSeed, shared]);
  useEffect(() => {
    if (selected !== CODE_MAIN_FILE && !files.some((file) => file.name === selected)) {
      setSelected(CODE_MAIN_FILE);
    }
  }, [files, selected]);
  useEffect(() => {
    paintCursors();
  }, [paintCursors]);
  useEffect(() => {
    fontSizeRef.current = fontSize;
  }, [fontSize]);
  useEffect(() => {
    const node = editorHost.current as unknown as ZoomTarget | null;
    if (!node || typeof node.addEventListener !== 'function') {
      return;
    }
    return attachEditorZoom(node, () => fontSizeRef.current, setFontSize);
  }, []);

  const mount = useCallback<OnMount>(
    (editor, monaco) => {
      editorRef.current = editor;
      monacoRef.current = monaco;
      registerPseudocode(monaco);
      bindingRef.current?.destroy();
      bindingRef.current = new MonacoTextBinding(shared, editor, monaco);
      decorationsRef.current = editor.createDecorationsCollection([]);
      commentProviders.current.forEach((provider) => provider.dispose());
      const comments = createCommentProvider({
        context: () => commentContext.current,
        baseUrl: SIGNALING_URL,
      });
      commentProviders.current = MONACO_COMMENT_LANGUAGES.map((id) =>
        monaco.languages.registerInlineCompletionsProvider(id, comments as never),
      );
      paintCursors();
    },
    [paintCursors, shared],
  );

  return (
    <View
      style={styles.panel}
      onLayout={(event) => setPanelHeight(event.nativeEvent.layout.height)}
    >
      <CodeControls
        showStdin={false}
        language={language}
        onLanguageChange={(next) => {
          shared.setLanguage(next);
          languageRef.current = next;
          rememberRunLanguage(next);
          setLanguage(next);
        }}
        stdin={stdin}
        onStdinChange={(value) => shared.replaceStdin(value)}
        onFormat={() => applyFormattedCode(language, shared, files, openFile, onFilesChange)}
        onRun={() => {
          const typed = editorRef.current?.getModel()?.getValue();
          if (typed != null && typed !== shared.text.toString()) {
            shared.replaceText(typed);
          }
          onRun(stdin, files, shared.text.toString(), languageRef.current);
        }}
        running={running}
        editors={editors}
        trailing={
          narrow ? null : (
            <View style={styles.fontInline}>
              <Pressable
                onPress={() => setFontSize((size) => clampEditorFont(size - 2))}
                accessibilityRole="button"
                accessibilityLabel="Smaller text"
                style={styles.fontButton}
              >
                <Text style={styles.fontLabel}>A-</Text>
              </Pressable>
              <Pressable
                onPress={() => setFontSize((size) => clampEditorFont(size + 2))}
                accessibilityRole="button"
                accessibilityLabel="Larger text"
                style={styles.fontButton}
              >
                <Text style={styles.fontLabel}>A+</Text>
              </Pressable>
            </View>
          )
        }
      />
      {narrow && (
        <View style={styles.fontRow}>
          <Pressable
            onPress={() => setFontSize((size) => clampEditorFont(size - 2))}
            accessibilityRole="button"
            accessibilityLabel="Smaller text"
            style={styles.fontButton}
          >
            <Text style={styles.fontLabel}>A-</Text>
          </Pressable>
          <Pressable
            onPress={() => setFontSize((size) => clampEditorFont(size + 2))}
            accessibilityRole="button"
            accessibilityLabel="Larger text"
            style={styles.fontButton}
          >
            <Text style={styles.fontLabel}>A+</Text>
          </Pressable>
          <Pressable
            onPress={() => setFilesOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel={showFiles ? 'Hide files' : 'Show files'}
            accessibilityState={{ expanded: showFiles }}
            style={[styles.fontButton, styles.filesToggle, showFiles && styles.fontButtonActive]}
          >
            <Text style={styles.fontLabel}>
              Files{files.length > 0 ? ` · ${files.length + 1}` : ''}
            </Text>
          </Pressable>
        </View>
      )}
      <View style={styles.body} onLayout={(event) => setBodyWidth(event.nativeEvent.layout.width)}>
        {showFiles && (
          <CodeFileManager
            language={language}
            files={files}
            selected={selected}
            onSelect={setSelected}
            onChange={onFilesChange}
          />
        )}
        <View ref={editorHost} style={[styles.editor, openFile ? styles.hidden : null]}>
          <Editor
            language={language}
            theme="vs-dark"
            defaultValue=""
            onMount={mount}
            options={{
              fontSize,
              wordWrap: 'on',
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
              inlineSuggest: { enabled: true },
            }}
          />
        </View>
        {openFile && (
          <TextInput
            style={[styles.fileEditor, { fontSize }]}
            value={openFile.content}
            onChangeText={editFile}
            multiline
            textAlignVertical="top"
            placeholder={`Contents of ${openFile.name}`}
            placeholderTextColor={colors.textSubtle}
          />
        )}
      </View>
      <ResizeHandle
        axis="y"
        label="Resize input and output panel"
        onDrag={(delta) =>
          setConsoleSize((current) =>
            clampConsoleHeight(
              clampConsoleHeight(current, panelHeightRef.current) - delta,
              panelHeightRef.current,
            ),
          )
        }
        onEnd={() => {
          if (consoleSize !== null) {
            storage.write(CONSOLE_HEIGHT_KEY, String(consoleSize));
          }
        }}
      />
      <CodeConsole
        runs={runs}
        stdin={stdin}
        onStdinChange={(value) => shared.replaceStdin(value)}
        height={consoleHeight}
        fontSize={Math.max(12, fontSize - 2)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    backgroundColor: colors.background,
    minWidth: 0,
  },
  fontRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  fontInline: {
    flexDirection: 'row',
    gap: 6,
  },
  fontButton: {
    borderRadius: 8,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  fontButtonActive: {
    backgroundColor: colors.primary,
  },
  filesToggle: {
    marginLeft: 'auto',
  },
  fontLabel: {
    color: colors.text,
    fontWeight: '700',
  },
  body: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 0,
  },
  editor: {
    flex: 1,
    overflow: 'hidden',
  },
  hidden: {
    width: 0,
    height: 0,
    flex: 0,
    overflow: 'hidden',
  },
  fileEditor: {
    flex: 1,
    color: colors.text,
    fontFamily: 'monospace',
    fontSize: 13,
    padding: 12,
    textAlignVertical: 'top',
  },
});
