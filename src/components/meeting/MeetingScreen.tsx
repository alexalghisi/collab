import { useDesktopInkOverlay } from '../../screenInk/desktopOverlay';
import { inksFor } from '../../screenInk/screenInk';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  clampPanelWidth,
  DEFAULT_PANEL_WIDTH,
  isCompactProblemLayout,
  PROBLEMS_PANEL_WIDTH_KEY,
  readPanelWidth,
} from '../../collaborare/layout';
import { useProblemBrowser } from '../../collaborare/useProblemBrowser';
import { storage } from '../../meeting/storage';
import { sharedRoomFiles } from '../../files/roomFiles';
import type { CollabSession } from '../../hooks/useCollabSession';
import { INVITE_ACTION_LABEL } from '../../meeting/invite';
import { colors } from '../../theme';
import { cameraOn, microphoneUnmuted } from '../../webrtc/captureState';
import { noiseFilterNotice, noiseSuppressionSupported } from '../../webrtc/noiseSuppression';
import { Button } from '../ui/Button';
import { VideoTile } from '../VideoTile';
import { ChatPanel } from './ChatPanel';
import { DevicePanel } from './DevicePanel';
import { FilesPanel } from './FilesPanel';
import { InvitePanel } from './InvitePanel';
import {
  codeFillsScreen,
  isCompactCall,
  isShortCall,
  sidePanelDocks,
  sidePanelFitsBesideCode,
  stripTileWidth,
  toolbarIsDense,
  toolbarWraps,
} from './callLayout';
import { CodePanel } from './CodePanel';
import { DraggablePip } from './DraggablePip';
import { FloatingWindow } from './FloatingWindow';
import { PANEL_SIDE_KEY, PanelDockContext, readPanelSide, type PanelSide } from './panelDock';
import { clampSidePanelWidth, readStoredSize, SIDE_PANEL_WIDTH_KEY } from './panelSizes';
import { ProblemsPanel } from './ProblemsPanel';
import { RESIZE_HANDLE_SIZE, ResizeHandle } from './ResizeHandle';
import { ParticipantsPanel, type ParticipantRow } from './ParticipantsPanel';
import { ReactionPicker } from './ReactionPicker';
import {
  SHARE_HEIGHT_SHARE,
  activeScreenSharer,
  screenShareFirst,
  sharedScreenWidth,
  spotlightAfterShareChange,
  withoutSpotlit,
} from './spotlightLayout';
import { TileSpotlight } from './TileSpotlight';
import { ToolbarButton } from './ToolbarButton';
import { Whiteboard } from './Whiteboard';

export interface MeetingScreenProps {
  session: CollabSession;
  /** Main room id; invites always point here, even from a breakout room. */
  roomId: string;
  displayName: string;
  onInvite?: CollabSession['sendInvite'];
}

type Participant = CollabSession['participants'][number];
type Panel = 'participants' | 'chat' | 'invite' | 'files' | 'devices' | null;
type Stage = 'grid' | 'whiteboard' | 'code';

const WIDE_LAYOUT_MIN_WIDTH = 900;
const TOOLBAR_BUTTONS = 14;
/** Room left around tiles by the strip's and the grid's padding. */
const TILE_AREA_GUTTER = 24;
/** Share of a phone's width for a presented screen floating over the editor. */
const SHARE_PIP_WIDTH_SHARE = 0.7;
/** On a laptop the floating shared screen stays small enough to code beside. */
const SHARE_PIP_MAX_WIDTH = 520;
const CAN_SHARE_SCREEN = Platform.OS === 'web';
const NOTICE_MS = 6000;

function columnsFor(tileCount: number, width: number): number {
  if (tileCount === 1) {
    return 1;
  }
  const max = width >= 1400 ? 4 : width >= WIDE_LAYOUT_MIN_WIDTH ? 3 : 2;
  return Math.min(tileCount, max);
}

export function MeetingScreen({ session, roomId, displayName, onInvite }: MeetingScreenProps) {
  const { width, height } = useWindowDimensions();
  // On a phone a panel covers the whole call, so start with the people in view.
  const [panel, setPanel] = useState<Panel>(() =>
    width < WIDE_LAYOUT_MIN_WIDTH ? null : session.messages.length > 0 ? 'chat' : 'invite',
  );
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [readCount, setReadCount] = useState(0);
  const [problemsOpen, setProblemsOpen] = useState(true);
  const [mobileProblem, setMobileProblem] = useState(false);
  const [problemWidth, setProblemWidth] = useState(DEFAULT_PANEL_WIDTH);
  const [spotlitPeerId, setSpotlitPeerId] = useState<string | null>(null);
  const [panelSide, setPanelSide] = useState<PanelSide>(() =>
    readPanelSide(storage.read(PANEL_SIDE_KEY)),
  );
  const [shareFloating, setShareFloating] = useState(true);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const panelDock = useMemo(
    () => ({
      side: panelSide,
      setSide: (side: PanelSide): void => {
        storage.write(PANEL_SIDE_KEY, side);
        setPanelSide(side);
      },
    }),
    [panelSide],
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [sideSize, setSideSize] = useState<number | null>(() =>
    readStoredSize(storage.read(SIDE_PANEL_WIDTH_KEY)),
  );
  const problems = useProblemBrowser(session);

  // When anyone opens a problem or runs the examples, bring the panel back on
  // every screen so the whole room looks at the same thing.
  const sharedRunAt = session.problemSync.host.examples?.at ?? 0;
  const problemSignal = `${problems.slug ?? ''}|${problems.listing ? 'list' : 'detail'}|${sharedRunAt}`;
  const lastProblemSignal = useRef(problemSignal);
  const compactRef = useRef(false);
  useEffect(() => {
    if (lastProblemSignal.current === problemSignal) {
      return;
    }
    lastProblemSignal.current = problemSignal;
    if (problems.slug && !problems.listing) {
      setProblemsOpen(true);
      if (compactRef.current) {
        setMobileProblem(true);
      }
    }
  }, [problemSignal, problems.slug, problems.listing]);

  const sharerPeerId = activeScreenSharer(session.participants);
  const previousSharer = useRef(sharerPeerId);
  useEffect(() => {
    const previous = previousSharer.current;
    previousSharer.current = sharerPeerId;
    setSpotlitPeerId((current) => spotlightAfterShareChange(current, previous, sharerPeerId));
  }, [sharerPeerId]);

  const stage: Stage = session.settings.stage;
  const wide = width >= WIDE_LAYOUT_MIN_WIDTH;
  const short = isShortCall(height);
  const wrapToolbar = toolbarWraps(width, height);
  const sideWidth = clampSidePanelWidth(sideSize, width);
  // While the code is open on a smaller screen, side panels float over it
  // instead of taking a column, so the editor keeps the same room everywhere.
  const sideDocked = wide && sidePanelDocks(width, stage, session.code !== null);
  const sideFloats = wide && !sideDocked;
  const sideSpace = sideDocked && panel ? sideWidth + RESIZE_HANDLE_SIZE : 0;
  const compactProblems = isCompactProblemLayout(width - sideSpace);
  compactRef.current = compactProblems;
  const widthRef = useRef(width);
  widthRef.current = width;
  const compact = isCompactCall(width);
  const fullCode = codeFillsScreen(width, stage, height);
  const showExtraTools = !compact || moreOpen;
  const gridWidth = width - sideSpace;
  const tileCount = session.participants.length + 1;
  const cellWidth = `${100 / columnsFor(tileCount, gridWidth)}%` as const;
  const unread = session.messages.length - readCount;

  useEffect(() => {
    if (session.messages.length > 0) {
      setPanel((current) => (current === 'invite' ? 'chat' : current));
    }
  }, [session.messages.length]);

  useEffect(() => {
    if (panel === 'chat') {
      setReadCount(session.messages.length);
    }
  }, [panel, session.messages.length]);

  const toggleNoiseFilter = (): void => {
    const next = !session.noiseSuppression;
    setNotice(noiseFilterNotice(next, noiseSuppressionSupported()));
    if (noiseSuppressionSupported()) {
      session.toggleNoiseSuppression();
    }
  };

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const togglePanel = (next: Exclude<Panel, null>): void => {
    setPanel((current) => (current === next ? null : next));
  };

  // On a laptop the code and the problem need the whole width: the side panel
  // steps aside when the code opens and comes back with the Invite or Chat button.
  useEffect(() => {
    if (stage === 'code' && !sidePanelFitsBesideCode(widthRef.current)) {
      setPanel(null);
    }
  }, [stage]);

  const toggleStage = (next: Exclude<Stage, 'grid'>): void => {
    session.updateSettings({ stage: stage === next ? 'grid' : next });
  };

  useEffect(() => {
    setProblemWidth(readPanelWidth(storage.read(PROBLEMS_PANEL_WIDTH_KEY), width - sideSpace));
  }, [width, sideSpace]);

  const problemsBudget = Math.max(320, width - sideSpace);
  const columnWidth = clampPanelWidth(problemWidth, problemsBudget);
  const problemsDocked =
    stage === 'code' && !compactProblems && problemsOpen && session.code !== null;
  const stageWidth =
    gridWidth - (problemsDocked ? columnWidth + RESIZE_HANDLE_SIZE : 0) - TILE_AREA_GUTTER;
  const shareStripWidth = sharedScreenWidth(stageWidth, height, SHARE_HEIGHT_SHARE.strip);
  const shareGridWidth = sharedScreenWidth(stageWidth, height, SHARE_HEIGHT_SHARE.grid);
  const dense =
    wide &&
    (short ||
      toolbarIsDense(
        gridWidth - (problemsDocked ? columnWidth + RESIZE_HANDLE_SIZE : 0),
        TOOLBAR_BUTTONS,
      ));
  const budgetRef = useRef(problemsBudget);
  budgetRef.current = problemsBudget;

  const resizeProblems = (delta: number): void => {
    setProblemWidth((current) => {
      const next = clampPanelWidth(current - delta, budgetRef.current);
      storage.write(PROBLEMS_PANEL_WIDTH_KEY, String(next));
      return next;
    });
  };

  const resizeSide = (delta: number): void => {
    setSideSize((current) => {
      const next = clampSidePanelWidth(
        clampSidePanelWidth(current, widthRef.current) - delta,
        widthRef.current,
      );
      storage.write(SIDE_PANEL_WIDTH_KEY, String(next));
      return next;
    });
  };

  const problemPanel = (
    <ProblemsPanel
      problems={problems.problems}
      loading={problems.loading}
      error={problems.error}
      stale={problems.stale}
      categories={problems.categories}
      grades={problems.grades}
      levels={problems.levels}
      text={problems.text}
      category={problems.category}
      olympGrade={problems.olympGrade}
      olympLevel={problems.olympLevel}
      slug={problems.slug}
      detail={problems.detail}
      detailLoading={problems.detailLoading}
      detailError={problems.detailError}
      followHost={problems.followHost}
      isHost={problems.isHost}
      history={problems.history}
      verdicts={problems.verdicts}
      examplesRunning={problems.examplesRunning}
      examplesBy={problems.examplesBy}
      confirming={problems.confirming}
      listing={problems.listing}
      onShowList={problems.showList}
      onText={problems.setText}
      onCategory={problems.setCategory}
      onOlympGrade={problems.setOlympGrade}
      onOlympLevel={problems.setOlympLevel}
      onSelect={problems.select}
      canNavigate={problems.canNavigate}
      onPrev={problems.prev}
      onNext={problems.next}
      onRandom={problems.random}
      onLoad={problems.requestLoad}
      onConfirmLoad={problems.confirmLoad}
      onRunExamples={problems.runExamples}
      onSubmit={problems.submitOnSite}
      onClose={() => {
        setProblemsOpen(false);
        setMobileProblem(false);
      }}
    />
  );

  const rows: ParticipantRow[] = [
    {
      peerId: session.selfPeerId ?? 'self',
      displayName,
      state: session.self,
      isSelf: true,
      isHost: session.hostPeerId === session.selfPeerId,
    },
    ...session.participants.map((participant) => ({
      peerId: participant.peerId,
      displayName: participant.displayName,
      state: participant.state,
      isSelf: false,
      isHost: participant.peerId === session.hostPeerId,
    })),
  ];
  const namesByPeerId: Record<string, string> = {};
  for (const row of rows) {
    namesByPeerId[row.peerId] = row.displayName;
  }
  const files = sharedRoomFiles(session.messages, session.boardFiles, namesByPeerId);

  const spotlit = session.participants.find(({ peerId }) => peerId === spotlitPeerId) ?? null;

  const desktopOverlay = useDesktopInkOverlay({
    sharing: session.self.screenSharing,
    selfPeerId: session.selfPeerId,
    inks: session.selfPeerId ? inksFor(session.screenInk, session.selfPeerId) : [],
    onDraw: session.addScreenInk,
    onErase: session.eraseScreenInk,
    onClear: session.clearScreenInk,
  });

  const inkFor = (targetPeerId: string) => ({
    targetPeerId,
    inks: inksFor(session.screenInk, targetPeerId),
    onDraw: session.addScreenInk,
    onErase: (strokeIds: string[]) => session.eraseScreenInk(targetPeerId, strokeIds),
    onClear: () => session.clearScreenInk(targetPeerId),
    // With the desktop overlay the sharer already sees the marks over their real screen.
    popout: !(desktopOverlay && targetPeerId === session.selfPeerId),
    autoFloat: targetPeerId === session.selfPeerId,
  });

  const remoteTile = (participant: Participant, fill: boolean): ReactNode => (
    <VideoTile
      label={participant.displayName}
      state={participant.state}
      stream={participant.stream}
      isHost={participant.peerId === session.hostPeerId}
      quality={session.linkQuality[participant.peerId]}
      fill={fill}
      onExpand={fill ? undefined : () => setSpotlitPeerId(participant.peerId)}
      ink={inkFor(participant.peerId)}
    />
  );

  const tiles = screenShareFirst(
    withoutSpotlit<ReactNode>(
      [
        [
          'self',
          <VideoTile
            label={`${displayName} (You)`}
            state={session.self}
            stream={session.localStream ?? undefined}
            isHost={session.hostPeerId === session.selfPeerId}
            mirror
            ink={session.selfPeerId ? inkFor(session.selfPeerId) : undefined}
          />,
        ],
        ...session.participants.map((participant): [string, ReactNode] => [
          participant.peerId,
          remoteTile(participant, false),
        ]),
      ],
      spotlit?.peerId ?? null,
    ),
    sharerPeerId,
  );
  const pipTile = tiles.find(([key]) => key !== 'self') ?? tiles[0];
  const sharer = session.participants.find(({ peerId }) => peerId === sharerPeerId) ?? null;
  const shareOnStage =
    stage !== 'grid' && !fullCode && sharer !== null && spotlit?.peerId !== sharer.peerId;
  const floatingSharer = shareOnStage && shareFloating && stageSize.width > 0 ? sharer : null;
  const stripTiles = floatingSharer
    ? tiles.filter(([key]) => key !== floatingSharer.peerId)
    : tiles;
  const panelLeft = sideDocked && panelSide === 'left';

  const sidePanel = panel && (
    <View
      style={
        sideDocked
          ? [styles.sidePanel, { width: sideWidth }]
          : sideFloats
            ? [
                styles.floatingPanel,
                panelSide === 'left' ? styles.floatingPanelLeft : styles.floatingPanelRight,
                { width: sideWidth },
              ]
            : styles.overlayPanel
      }
      testID={sideFloats ? 'side-panel-floating' : undefined}
    >
      <PanelDockContext.Provider value={wide ? panelDock : null}>
        {panel === 'participants' && (
          <ParticipantsPanel
            rows={rows}
            host={session.isHost ? session : null}
            onClose={() => setPanel(null)}
          />
        )}
        {panel === 'chat' && (
          <ChatPanel
            messages={session.messages}
            selfPeerId={session.selfPeerId}
            selfSessionId={session.sessionId}
            onSend={session.sendMessage}
            onEdit={session.editMessage}
            onDelete={session.deleteMessage}
            onUpload={session.shareFile}
            onClose={() => setPanel(null)}
          />
        )}
        {panel === 'invite' && (
          <InvitePanel
            roomId={roomId}
            hostName={displayName}
            onSend={onInvite ?? session.sendInvite}
            onClose={() => setPanel(null)}
          />
        )}
        {panel === 'files' && (
          <FilesPanel
            files={files}
            onUpload={session.shareFile}
            onShare={(file) => session.sendMessage({ text: '', file })}
            onClose={() => setPanel(null)}
          />
        )}
        {panel === 'devices' && (
          <DevicePanel
            devices={session.devices}
            selected={session.selectedDevices}
            onChoose={(kind, deviceId) => void session.chooseDevice(kind, deviceId)}
            onClose={() => setPanel(null)}
          />
        )}
      </PanelDockContext.Provider>
    </View>
  );

  return (
    <View style={styles.screen}>
      {panelLeft && sidePanel}
      {panelLeft && panel && (
        <ResizeHandle axis="x" label="Resize side panel" onDrag={(delta) => resizeSide(-delta)} />
      )}
      <View style={styles.mainColumn}>
        <View style={[styles.header, short && styles.headerShort]}>
          <View style={styles.headerText}>
            <Text style={[styles.roomTitle, short && styles.roomTitleShort]} numberOfLines={1}>
              {session.roomId ?? roomId}
            </Text>
            <Text style={[styles.roomMeta, short && styles.roomMetaShort]} numberOfLines={1}>
              {tileCount === 1
                ? wide && panel === 'invite'
                  ? 'Only you so far — send the invite on the right'
                  : 'Only you so far — tap Invite to add someone'
                : `${tileCount} participants`}
              {session.breakoutOf ? ` · breakout room of ${session.breakoutOf}` : ''}
            </Text>
          </View>
          {session.breakoutOf && (
            <Button
              label="Return to main room"
              icon="arrow-undo"
              variant="secondary"
              compact
              onPress={session.returnToMain}
            />
          )}
          {shareOnStage && !shareFloating && (
            <Button
              label="Pop out screen"
              icon="open-outline"
              variant="secondary"
              compact
              onPress={() => setShareFloating(true)}
            />
          )}
          <Pressable
            style={[styles.inviteButton, panel === 'invite' && styles.inviteButtonActive]}
            onPress={() => togglePanel('invite')}
            accessibilityRole="button"
            accessibilityLabel="Invite someone"
          >
            <Ionicons name="person-add-outline" size={16} color={colors.text} />
            <Text style={styles.inviteText}>{INVITE_ACTION_LABEL}</Text>
          </Pressable>
        </View>

        <View style={styles.body}>
          {stage !== 'grid' ? (
            <View
              style={styles.stage}
              onLayout={({ nativeEvent: { layout } }) =>
                setStageSize((current) =>
                  current.width === layout.width && current.height === layout.height
                    ? current
                    : { width: layout.width, height: layout.height },
                )
              }
            >
              {floatingSharer && (
                <FloatingWindow
                  title={`${floatingSharer.displayName}'s screen`}
                  expandLabel={`Expand ${floatingSharer.displayName}`}
                  bounds={stageSize}
                  initialWidth={shareStripWidth}
                  onExpand={() => setSpotlitPeerId(floatingSharer.peerId)}
                  onDock={() => setShareFloating(false)}
                >
                  {remoteTile(floatingSharer, true)}
                </FloatingWindow>
              )}
              {!fullCode && stripTiles.length > 0 && (
                <ScrollView
                  horizontal
                  style={styles.stripScroll}
                  contentContainerStyle={styles.strip}
                >
                  {stripTiles.map(([key, tile]) => (
                    <View
                      key={key}
                      style={[
                        styles.cell,
                        { width: key === sharerPeerId ? shareStripWidth : stripTileWidth(height) },
                      ]}
                    >
                      {tile}
                    </View>
                  ))}
                </ScrollView>
              )}
              {fullCode && (
                <DraggablePip
                  width={
                    pipTile?.[0] === sharerPeerId
                      ? Math.min(width * SHARE_PIP_WIDTH_SHARE, SHARE_PIP_MAX_WIDTH)
                      : undefined
                  }
                >
                  {pipTile?.[1]}
                </DraggablePip>
              )}
              {stage === 'whiteboard' ? (
                <Whiteboard
                  strokes={session.strokes}
                  boardFiles={session.boardFiles}
                  boardItems={session.boardItems}
                  onSaveItem={session.saveBoardItem}
                  onMoveEntry={session.moveBoardEntry}
                  selfPeerId={session.selfPeerId}
                  onAddStroke={session.addStroke}
                  onRemoveStrokes={session.removeStrokes}
                  onAddBoardFile={session.addBoardFile}
                  onRemoveBoardFiles={session.removeBoardFiles}
                  onUploadFile={session.shareFile}
                />
              ) : (
                session.code && (
                  <View style={styles.codeRow}>
                    {compactProblems ? (
                      <View style={styles.codePane}>
                        <View style={styles.problemTabs} accessibilityRole="tablist">
                          <ProblemTab
                            label="Code"
                            selected={!mobileProblem}
                            onPress={() => setMobileProblem(false)}
                          />
                          <ProblemTab
                            label="Problem"
                            selected={mobileProblem}
                            onPress={() => setMobileProblem(true)}
                          />
                        </View>
                        {mobileProblem ? (
                          problemPanel
                        ) : (
                          <CodePanel
                            document={session.code}
                            runs={session.runs}
                            files={session.workspaceFiles}
                            selfPeerId={session.selfPeerId}
                            onRun={session.runCode}
                            onFilesChange={session.updateWorkspaceFiles}
                            stdinSeed={problems.stdinSeed}
                            problem={problems.detail}
                          />
                        )}
                      </View>
                    ) : (
                      <View style={styles.codePane}>
                        <CodePanel
                          document={session.code}
                          runs={session.runs}
                          files={session.workspaceFiles}
                          selfPeerId={session.selfPeerId}
                          onRun={session.runCode}
                          onFilesChange={session.updateWorkspaceFiles}
                          stdinSeed={problems.stdinSeed}
                          problem={problems.detail}
                        />
                      </View>
                    )}
                  </View>
                )
              )}
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.grid}>
              {tiles.map(([key, tile]) => (
                <View
                  key={key}
                  style={[
                    styles.cell,
                    { width: key === sharerPeerId ? shareGridWidth : cellWidth },
                  ]}
                >
                  {tile}
                </View>
              ))}
            </ScrollView>
          )}
        </View>

        {reactionsOpen && (
          <ReactionPicker
            onPick={(emoji) => {
              session.sendReaction(emoji);
              setReactionsOpen(false);
            }}
          />
        )}

        {notice && (
          <View style={styles.notice} accessibilityRole="alert">
            <Ionicons name="information-circle" size={18} color={colors.text} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        )}

        {session.error && (
          <Pressable
            style={styles.errorBanner}
            onPress={() => void session.retryMedia()}
            accessibilityRole="button"
            accessibilityLabel="Try the camera and microphone again"
          >
            <Ionicons name="alert-circle" size={18} color={colors.text} />
            <Text style={styles.micBannerText}>{session.error}</Text>
          </Pressable>
        )}

        {session.localStream !== null &&
          session.localStream.getAudioTracks()[0]?.readyState !== 'live' && (
            <Pressable
              style={styles.micBanner}
              onPress={session.toggleMic}
              accessibilityRole="button"
              accessibilityLabel="Turn on microphone"
            >
              <Ionicons name="mic" size={18} color={colors.text} />
              <Text style={styles.micBannerText}>
                Tap to turn on the microphone so others can hear you
              </Text>
            </Pressable>
          )}

        <View style={styles.toolbarBar}>
          <ScrollView
            horizontal={!wrapToolbar}
            scrollEnabled={!wrapToolbar}
            showsHorizontalScrollIndicator={false}
            style={styles.toolbarScroll}
            contentContainerStyle={[
              styles.toolbar,
              wrapToolbar && styles.toolbarWrap,
              short && styles.toolbarShort,
            ]}
          >
            <ToolbarButton
              dense={dense}
              icon={microphoneUnmuted(session.localStream) ? 'mic' : 'mic-off'}
              label={microphoneUnmuted(session.localStream) ? 'Mute' : 'Unmute'}
              danger={!microphoneUnmuted(session.localStream)}
              onPress={session.toggleMic}
            />
            <ToolbarButton
              dense={dense}
              icon={cameraOn(session.localStream) ? 'videocam' : 'videocam-off'}
              label={cameraOn(session.localStream) ? 'Stop video' : 'Start video'}
              danger={!cameraOn(session.localStream)}
              disabled={session.self.screenSharing}
              onPress={() => void session.toggleCamera()}
            />
            <ToolbarButton
              dense={dense}
              icon={session.noiseSuppression ? 'pulse' : 'pulse-outline'}
              label="Denoise"
              active={session.noiseSuppression}
              onPress={toggleNoiseFilter}
            />
            <ToolbarButton
              dense={dense}
              icon={session.speakerLabel === 'Headphones' ? 'headset' : 'volume-high'}
              label={session.speakerLabel}
              onPress={() => void session.cycleSpeaker()}
            />
            {showExtraTools && CAN_SHARE_SCREEN && (
              <ToolbarButton
                dense={dense}
                icon="desktop-outline"
                label={session.self.screenSharing ? 'Stop share' : 'Share screen'}
                active={session.self.screenSharing}
                onPress={() => void session.toggleScreenShare()}
              />
            )}
            {showExtraTools && (
              <ToolbarButton
                dense={dense}
                icon={session.self.handRaised ? 'hand-left' : 'hand-left-outline'}
                label={session.self.handRaised ? 'Lower hand' : 'Raise hand'}
                active={session.self.handRaised}
                onPress={session.toggleHand}
              />
            )}
            {showExtraTools && (
              <ToolbarButton
                dense={dense}
                icon="happy-outline"
                label="React"
                active={reactionsOpen}
                onPress={() => setReactionsOpen((open) => !open)}
              />
            )}
            {showExtraTools && (
              <ToolbarButton
                dense={dense}
                icon="brush"
                label="Whiteboard"
                active={stage === 'whiteboard'}
                onPress={() => toggleStage('whiteboard')}
              />
            )}
            <ToolbarButton
              dense={dense}
              icon="code-slash"
              label="Code"
              active={stage === 'code'}
              onPress={() => toggleStage('code')}
            />
            <ToolbarButton
              dense={dense}
              icon="library-outline"
              label="Problems"
              active={stage === 'code' && (compactProblems ? mobileProblem : problemsOpen)}
              onPress={() => {
                if (stage !== 'code') {
                  session.updateSettings({ stage: 'code' });
                  setProblemsOpen(true);
                  setMobileProblem(true);
                  return;
                }
                if (compactProblems) {
                  setMobileProblem((open) => !open);
                  return;
                }
                setProblemsOpen((open) => !open);
              }}
            />
            {compact && (
              <ToolbarButton
                dense={dense}
                icon="ellipsis-horizontal"
                label={moreOpen ? 'Less' : 'More'}
                active={moreOpen}
                onPress={() => setMoreOpen((open) => !open)}
              />
            )}
            {showExtraTools && (
              <ToolbarButton
                dense={dense}
                icon="people"
                label="Participants"
                active={panel === 'participants'}
                onPress={() => togglePanel('participants')}
              />
            )}
            {showExtraTools && (
              <ToolbarButton
                dense={dense}
                icon="chatbubble-ellipses"
                label="Chat"
                active={panel === 'chat'}
                badge={unread}
                onPress={() => togglePanel('chat')}
              />
            )}
            {showExtraTools && (
              <ToolbarButton
                dense={dense}
                icon="folder-outline"
                label="Files"
                active={panel === 'files'}
                badge={files.length}
                onPress={() => togglePanel('files')}
              />
            )}
            {showExtraTools && (
              <ToolbarButton
                dense={dense}
                icon="settings-outline"
                label="Devices"
                active={panel === 'devices'}
                onPress={() => togglePanel('devices')}
              />
            )}
          </ScrollView>
          {/* Leave stays in reach however many tools scroll beside it. */}
          <View style={styles.toolbarEnd}>
            <ToolbarButton
              dense={dense}
              icon="exit-outline"
              label="Leave"
              danger
              onPress={session.leave}
            />
          </View>
        </View>
      </View>
      {problemsDocked && (
        <>
          <ResizeHandle axis="x" label="Resize problems panel" onDrag={resizeProblems} />
          <View style={[styles.problemsColumn, { width: columnWidth }]}>{problemPanel}</View>
        </>
      )}
      {!panelLeft && panel && sideDocked && (
        <ResizeHandle axis="x" label="Resize side panel" onDrag={resizeSide} />
      )}
      {!panelLeft && sidePanel}
      {spotlit && (
        <TileSpotlight
          title={spotlit.displayName}
          micOn={microphoneUnmuted(session.localStream)}
          onToggleMic={session.toggleMic}
          onClose={() => setSpotlitPeerId(null)}
        >
          {remoteTile(spotlit, true)}
        </TileSpotlight>
      )}
    </View>
  );
}

function ProblemTab({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={[styles.problemTab, selected && styles.problemTabSelected]}
    >
      <Text style={styles.problemTabText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    flexDirection: 'row',
    height: '100%',
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  mainColumn: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    height: '100%',
  },
  problemsColumn: {
    alignSelf: 'stretch',
    height: '100%',
    minHeight: 0,
    flexShrink: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  headerShort: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  headerText: {
    flex: 1,
  },
  roomTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  roomTitleShort: {
    fontSize: 15,
  },
  roomMeta: {
    color: colors.textMuted,
    fontSize: 13,
  },
  roomMetaShort: {
    fontSize: 12,
  },
  inviteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceRaised,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  inviteButtonActive: {
    backgroundColor: colors.primary,
  },
  inviteText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  body: {
    flex: 1,
    flexDirection: 'row',
  },
  stageRow: {
    flex: 1,
    flexDirection: 'row',
    minWidth: 0,
  },
  stage: {
    flex: 1,
    minWidth: 0,
  },
  codeRow: {
    flex: 1,
    flexDirection: 'row',
    minWidth: 0,
  },
  codePane: {
    flex: 1,
    minWidth: 0,
  },
  problemTabs: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  problemTab: {
    borderRadius: 999,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  problemTabSelected: {
    backgroundColor: colors.primary,
  },
  problemTabText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  stripScroll: {
    flexGrow: 0,
  },
  strip: {
    paddingHorizontal: 6,
    paddingTop: 6,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  cell: {
    padding: 6,
  },
  sidePanel: {
    alignSelf: 'stretch',
    height: '100%',
    minHeight: 0,
    flexShrink: 0,
  },
  overlayPanel: {
    ...StyleSheet.absoluteFillObject,
  },
  floatingPanel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    zIndex: 20,
    boxShadow: '0 12px 40px rgba(0,0,0,0.55)',
  },
  floatingPanelRight: {
    right: 0,
  },
  floatingPanelLeft: {
    left: 0,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 12,
    backgroundColor: colors.danger,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  micBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 12,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  noticeText: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  micBannerText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  toolbarBar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  toolbarScroll: {
    flex: 1,
    minWidth: 0,
  },
  toolbar: {
    flexGrow: 1,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  toolbarShort: {
    paddingVertical: 4,
  },
  /** A wide window has room for a second row, so no tool is ever scrolled out of sight. */
  toolbarWrap: {
    flexWrap: 'wrap',
    rowGap: 4,
  },
  toolbarEnd: {
    paddingLeft: 4,
    paddingRight: 8,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
});
