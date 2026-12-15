import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import * as Y from 'yjs';
import { REJECTION_MESSAGES, stdinFrom } from '../../src/code/execution';
import { mergeWorkspaceFiles, normalizeWorkspaceFiles } from '../../src/code/workspaceFiles';
import type { WorkspaceFile } from '../../src/code/workspaceFiles';
import { decodeUpdate, encodeUpdate } from '../../src/code/updates';
import type { MeetingAssistant } from '../../src/assistant/MeetingAssistant';
import { ExecutionService, createRunnerFromEnv } from './execution/ExecutionService';
import { acceptAssistantAsk, createMeetingAssistant, runAssistant } from './assistant/service';
import { attachmentPath, FileStore } from './files/FileStore';
import {
  normalizeChatDelete,
  normalizeChatDraft,
  normalizeChatEdit,
} from '../../src/chat/messages';
import type { FileAttachment } from '../../src/files/attachments';
import { normalizeTranscriptSegment, type TranscriptSegment } from '../../src/transcript/segments';
import { normalizeBoardFile } from '../../src/whiteboard/boardFiles';
import { normalizeInkErase, normalizeScreenInk } from '../../src/screenInk/screenInk';
import {
  applyBoardMove,
  MAX_BOARD_ITEMS,
  normalizeBoardItem,
  normalizeBoardMove,
  upsertById,
} from '../../src/whiteboard/boardItems';
import {
  applyProblemSelect,
  EMPTY_SHARED_PROBLEM,
  normalizeSharedProblem,
} from '../../src/collaborare/sync';
import {
  DEFAULT_ROOM_SETTINGS,
  INITIAL_PEER_STATE,
  normalizeRoomSettings,
  type BoardFile,
  type BoardItem,
  type ChatMessage,
  type ClientToServerEvents,
  type PeerInfo,
  type PeerState,
  type RoomSettings,
  type ServerToClientEvents,
  type SharedProblem,
  type Stroke,
  type WaitingPeer,
} from '../../src/signaling/events';
import type { CodeLanguage } from '../../src/code/languages';

export interface SocketData {
  sessionId?: string;
  roomId?: string;
  displayName?: string;
  accountName?: string;
  accountId?: string;
  joinedAt?: number;
  state?: PeerState;
  /** Set while the socket sits in a waiting room instead of the room itself. */
  waitingFor?: string;
}

/**
 * How long a participant whose connection dropped (Wi-Fi hand-off, a phone
 * locking, a proxy recycling the socket) keeps their seat before the room is
 * told they left. Audio and video flow peer to peer and usually survive the
 * drop untouched, so announcing a departure right away would make everyone
 * hang up on a call that was still working.
 */
export const RETURN_GRACE_MS = 30_000;

/**
 * Server options the signaling handlers rely on. Connection state recovery
 * gives a socket that comes back within the window its old id, rooms and data,
 * and replays what it missed (offers, answers, ICE), so the peer links built
 * on that id keep working. It is a little shorter than the grace period so a
 * recovered socket always finds its seat still held.
 */
export const SIGNALING_SERVER_OPTIONS = {
  connectionStateRecovery: {
    maxDisconnectionDuration: RETURN_GRACE_MS - 5_000,
    skipMiddlewares: true,
  },
};

/** Disconnect reasons that mean the network failed, not that someone left. */
const UNPLANNED_DISCONNECTS = new Set([
  'transport close',
  'transport error',
  'ping timeout',
  'forced close',
]);

interface AwaySeat {
  readonly roomId: string;
  readonly data: SocketData;
  readonly timer: ReturnType<typeof setTimeout>;
}

/** Participants who dropped without leaving, by peer id, until they return or time out. */
const away = new Map<string, AwaySeat>();

export type CollabServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

type CollabServerSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

/** Shared, non-media state of a room; dropped once the last participant leaves. */
interface RoomState {
  hostPeerId: string;
  strokes: Stroke[];
  boardFiles: BoardFile[];
  boardItems: BoardItem[];
  /** Recent chat, kept so the assistant can read what the room said. */
  messages: ChatMessage[];
  /** Spoken turns so far; a late joiner gets the same log as everyone else. */
  transcript: TranscriptSegment[];
  /** Merged shared editor document, so a late joiner gets the current code. */
  code: Y.Doc;
  codeEdited: boolean;
  /** Extra files next to the shared program (`date.in`, `date.out`, …). */
  workspaceFiles: WorkspaceFile[];
  problem: SharedProblem;
  settings: RoomSettings;
  waiting: Map<string, WaitingPeer>;
  /** Sessions that passed the waiting room (or joined before it was enabled). */
  admitted: Set<string>;
  /** Sessions the host removed; they are out of the room and may not come back. */
  removed: Set<string>;
}

const rooms = new Map<string, RoomState>();

/**
 * Files shared in a room, owned here because they live and die with the room the
 * same way its strokes and its editor document do.
 */
export const files = new FileStore();

/**
 * Whether a session may still act in a room. The upload endpoint has no socket
 * to ask, and a participant the host removed must not be able to keep sending
 * files through the door the socket no longer opens.
 */
export function isAdmitted(roomId: string, sessionId: string): boolean {
  const room = rooms.get(roomId);
  return room !== undefined && room.admitted.has(sessionId) && !room.removed.has(sessionId);
}

/** Socket.IO channel grouping the participants of a room's breakout rooms. */
const breakoutChannel = (mainRoomId: string) => `${mainRoomId}:breakout`;

function roomOf(roomId: string, firstPeerId: string): RoomState {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      hostPeerId: firstPeerId,
      strokes: [],
      boardFiles: [],
      boardItems: [],
      messages: [],
      transcript: [],
      code: new Y.Doc(),
      codeEdited: false,
      workspaceFiles: [],
      problem: EMPTY_SHARED_PROBLEM,
      settings: DEFAULT_ROOM_SETTINGS,
      waiting: new Map(),
      admitted: new Set(),
      removed: new Set(),
    };
    rooms.set(roomId, room);
  }
  return room;
}

async function listRoomPeers(
  io: CollabServer,
  roomId: string,
  excludeId: string,
): Promise<PeerInfo[]> {
  const sockets = await io.in(roomId).fetchSockets();
  return sockets
    .filter((peer) => peer.id !== excludeId)
    .map((peer) => ({
      peerId: peer.id,
      displayName: peer.data.displayName ?? 'Guest',
      joinedAt: peer.data.joinedAt ?? 0,
      state: peer.data.state ?? INITIAL_PEER_STATE,
    }));
}

function notifyWaitingList(io: CollabServer, room: RoomState): void {
  io.to(room.hostPeerId).emit('waiting:update', [...room.waiting.values()]);
}

async function admit(io: CollabServer, socket: CollabServerSocket, roomId: string): Promise<void> {
  const joinedAt = Date.now();
  socket.data.joinedAt = joinedAt;
  socket.data.waitingFor = undefined;
  socket.data.roomId = roomId;
  const { displayName = 'Guest', state = INITIAL_PEER_STATE } = socket.data;

  const peers = await listRoomPeers(io, roomId, socket.id);
  await socket.join(roomId);
  const room = roomOf(roomId, socket.id);
  if (socket.data.sessionId) {
    room.admitted.add(socket.data.sessionId);
  }

  // Sent through the socket's own room rather than straight down the socket:
  // room traffic carries a resume offset, so even a peer that has heard
  // nothing else yet can recover its connection after a drop.
  io.to(socket.id).emit('room:joined', {
    selfPeerId: socket.id,
    selfJoinedAt: joinedAt,
    hostPeerId: room.hostPeerId,
    peers,
    strokes: room.strokes,
    settings: room.settings,
    code: room.codeEdited ? encodeUpdate(Y.encodeStateAsUpdate(room.code)) : null,
    transcript: room.transcript,
    messages: room.messages,
    boardFiles: room.boardFiles,
    boardItems: room.boardItems,
    workspaceFiles: room.workspaceFiles,
    problem: room.problem,
  });
  socket.to(roomId).emit('peer:joined', { peerId: socket.id, displayName, joinedAt, state });
}

/**
 * Takes a participant out of the room rather than trusting them to leave when
 * told to: without this a removed client could keep sending chat, editor updates
 * or execution requests, since nothing but its own good manners stopped it.
 */
async function evict(
  io: CollabServer,
  room: RoomState,
  roomId: string,
  targetPeerId: string,
): Promise<void> {
  const target = io.sockets.sockets.get(targetPeerId);
  if (target?.data.roomId !== roomId) {
    return;
  }
  const { sessionId } = target.data;
  if (sessionId) {
    room.admitted.delete(sessionId);
    room.removed.add(sessionId);
  }
  target.emit('host:command', { action: 'remove' });
  target.data.roomId = undefined;
  await target.leave(roomId);
  io.to(roomId).emit('peer:left', targetPeerId);
  await handleLeave(io, roomId, targetPeerId);
}

export function isSameOccupant(
  a: { sessionId?: string; accountId?: string; displayName?: string },
  b: { sessionId?: string; accountId?: string; displayName?: string },
): boolean {
  if (a.sessionId && b.sessionId && a.sessionId === b.sessionId) {
    return true;
  }
  if (a.accountId && b.accountId && a.accountId === b.accountId) {
    return true;
  }
  const left = a.displayName?.trim().toLowerCase();
  const right = b.displayName?.trim().toLowerCase();
  return Boolean(left && right && left === right);
}

async function detachSocket(
  io: CollabServer,
  roomId: string,
  target: CollabServerSocket,
  keepRoom: boolean,
): Promise<void> {
  target.emit('session:replaced');
  target.data.roomId = undefined;
  target.data.waitingFor = undefined;
  await target.leave(roomId);
  io.to(roomId).emit('peer:left', target.id);
  // The host seat was already handed to the incoming socket, so this never
  // passes the host role to someone else; with a successor joining, an empty
  // room is not a finished one.
  await handleLeave(io, roomId, target.id, { keepRoom });
  target.disconnect(true);
}

/**
 * One live socket per person: a refresh or second tab takes the existing seat
 * instead of leaving a ghost tile (and a second microphone) in the room.
 */
async function takeSeat(
  io: CollabServer,
  socket: CollabServerSocket,
  roomId: string,
  { keepRoom }: { keepRoom: boolean },
): Promise<boolean> {
  const tookAwayHost = await releaseAwaySeats(io, socket, roomId, keepRoom);
  const room = rooms.get(roomId);
  if (room) {
    let waitingChanged = false;
    for (const peerId of [...room.waiting.keys()]) {
      const waiter = io.sockets.sockets.get(peerId);
      if (waiter && waiter.id !== socket.id && isSameOccupant(waiter.data, socket.data)) {
        room.waiting.delete(peerId);
        waiter.data.waitingFor = undefined;
        waiter.emit('session:replaced');
        waiter.disconnect(true);
        waitingChanged = true;
      }
    }
    if (waitingChanged) {
      notifyWaitingList(io, room);
    }
  }

  const occupants = await io.in(roomId).fetchSockets();
  let keepHost = false;
  for (const other of occupants) {
    if (other.id === socket.id || !isSameOccupant(other.data, socket.data)) {
      continue;
    }
    const live = io.sockets.sockets.get(other.id);
    if (!live) {
      continue;
    }
    const occupied = rooms.get(roomId);
    if (occupied?.hostPeerId === live.id) {
      keepHost = true;
      occupied.hostPeerId = socket.id;
    }
    await detachSocket(io, roomId, live, keepRoom);
  }
  if (keepHost) {
    const current = rooms.get(roomId);
    if (current) {
      current.hostPeerId = socket.id;
    }
  }
  return keepHost || tookAwayHost;
}

function authorIds(socket: CollabServerSocket): string[] {
  return [socket.id, socket.data.sessionId].filter((id): id is string => Boolean(id));
}

function ownChatMessage(
  room: RoomState,
  socket: CollabServerSocket,
  id: string,
): ChatMessage | undefined {
  const message = room.messages.find((entry) => entry.id === id);
  if (!message || message.deletedAt || !authorIds(socket).includes(message.peerId)) {
    return undefined;
  }
  return message;
}

function replaceChatMessage(room: RoomState, next: ChatMessage): void {
  const index = room.messages.findIndex((entry) => entry.id === next.id);
  if (index >= 0) {
    room.messages[index] = next;
  }
}

function someoneAway(roomId: string, exceptPeerId: string): boolean {
  for (const [peerId, seat] of away) {
    if (peerId !== exceptPeerId && seat.roomId === roomId) {
      return true;
    }
  }
  return false;
}

/** Tells the room someone is gone for good, and hands over what they held. */
async function announceLeave(
  io: CollabServer,
  roomId: string,
  peerId: string,
  keepRoom = false,
): Promise<void> {
  const seat = away.get(peerId);
  if (seat) {
    clearTimeout(seat.timer);
    away.delete(peerId);
  }
  io.to(roomId).emit('peer:left', peerId);
  await handleLeave(io, roomId, peerId, { keepRoom });
}

/**
 * A participant who could not recover their old connection (the page was
 * reloaded, the drop outlasted the recovery window) comes back under a new id.
 * Their old seat must go at once, or the room shows them twice.
 */
async function releaseAwaySeats(
  io: CollabServer,
  socket: CollabServerSocket,
  roomId: string,
  keepRoom: boolean,
): Promise<boolean> {
  let keepHost = false;
  for (const [peerId, seat] of [...away]) {
    if (seat.roomId !== roomId || peerId === socket.id || !isSameOccupant(seat.data, socket.data)) {
      continue;
    }
    const room = rooms.get(roomId);
    if (room?.hostPeerId === peerId) {
      keepHost = true;
      room.hostPeerId = socket.id;
    }
    await announceLeave(io, roomId, peerId, keepRoom);
  }
  return keepHost;
}

/**
 * `keepRoom` is set when the leaving socket is being replaced by another one of
 * the same person that is about to join: the room is momentarily empty, but its
 * board, chat, code and uploaded files belong to the person coming back.
 */
async function handleLeave(
  io: CollabServer,
  roomId: string,
  peerId: string,
  { keepRoom = false }: { keepRoom?: boolean } = {},
): Promise<void> {
  const room = rooms.get(roomId);
  const remaining = await listRoomPeers(io, roomId, peerId);
  if (remaining.length === 0 && (keepRoom || someoneAway(roomId, peerId))) {
    return;
  }
  if (remaining.length === 0) {
    room?.code.destroy();
    rooms.delete(roomId);
    files.clearRoom(roomId);
    return;
  }
  if (room && room.hostPeerId === peerId) {
    const [next] = [...remaining].sort((a, b) => a.joinedAt - b.joinedAt);
    room.hostPeerId = next.peerId;
    io.to(roomId).emit('room:host', next.peerId);
    notifyWaitingList(io, room);
  }
}

function registerSocket(
  io: CollabServer,
  socket: CollabServerSocket,
  execution: ExecutionService,
  assistant: MeetingAssistant,
): void {
  const currentRoom = (): RoomState | undefined =>
    socket.data.roomId ? rooms.get(socket.data.roomId) : undefined;
  const hostedRoom = (): RoomState | undefined => {
    const room = currentRoom();
    return room?.hostPeerId === socket.id ? room : undefined;
  };

  socket.on('room:join', async ({ sessionId, roomId, displayName, state, breakoutOf }) => {
    socket.data.sessionId = sessionId;
    socket.data.displayName = socket.data.accountName || displayName;
    socket.data.state = state;
    if (breakoutOf) {
      await socket.join(breakoutChannel(breakoutOf));
    }

    const room = rooms.get(roomId);
    if (room?.removed.has(sessionId)) {
      socket.emit('room:denied');
      return;
    }
    if (room && room.settings.waitingRoom && !room.admitted.has(sessionId)) {
      await takeSeat(io, socket, roomId, { keepRoom: false });
      socket.data.waitingFor = roomId;
      room.waiting.set(socket.id, { peerId: socket.id, displayName });
      socket.emit('room:waiting');
      notifyWaitingList(io, room);
      return;
    }
    const keepHost = await takeSeat(io, socket, roomId, { keepRoom: true });
    await admit(io, socket, roomId);
    if (keepHost) {
      io.to(roomId).emit('room:host', socket.id);
    }
  });

  socket.on('waiting:decide', async ({ peerId, admit: shouldAdmit }) => {
    const room = hostedRoom();
    const target = io.sockets.sockets.get(peerId);
    if (!room || !socket.data.roomId || !room.waiting.delete(peerId) || !target) {
      return;
    }
    notifyWaitingList(io, room);
    if (shouldAdmit) {
      await admit(io, target, socket.data.roomId);
    } else {
      target.data.waitingFor = undefined;
      target.emit('room:denied');
    }
  });

  socket.on('room:settings', (settings) => {
    const room = currentRoom();
    const roomId = socket.data.roomId;
    if (!room || !roomId) {
      return;
    }
    const asked = room.hostPeerId === socket.id ? settings : { stage: settings?.stage };
    const next = normalizeRoomSettings(asked, room.settings);
    const closingBreakouts = room.settings.breakoutOpen && !next.breakoutOpen;
    room.settings = next;
    io.to(roomId).emit('room:settings', next);
    if (closingBreakouts) {
      io.to(breakoutChannel(roomId)).emit('host:command', { action: 'move', roomId });
    }
  });

  socket.on('host:command', async ({ targetPeerId, command }) => {
    const room = hostedRoom();
    const roomId = socket.data.roomId;
    if (!room || !roomId) {
      return;
    }
    if (targetPeerId === null) {
      socket.to(roomId).emit('host:command', command);
      return;
    }
    if (command.action === 'remove') {
      await evict(io, room, roomId, targetPeerId);
      return;
    }
    io.to(targetPeerId).emit('host:command', command);
  });

  socket.on('peer:state', (state) => {
    const { roomId } = socket.data;
    if (roomId) {
      socket.data.state = state;
      socket.to(roomId).emit('peer:state', { peerId: socket.id, state });
    }
  });

  socket.on('chat:message', (draft) => {
    const { roomId, displayName, sessionId } = socket.data;
    const message = normalizeChatDraft(draft);
    if (!roomId || !message) {
      return;
    }
    // The sender describes its own attachment, so the description is replaced
    // with the store's: a client could otherwise put any name, size or url on
    // somebody else's file, or on a file from another room.
    let file: FileAttachment | null = null;
    if (message.file) {
      const stored = files.get(message.file.id);
      if (!stored || stored.roomId !== roomId || stored.uploadedBy !== sessionId) {
        return;
      }
      file = {
        id: stored.id,
        name: stored.name,
        mimeType: stored.mimeType,
        size: stored.bytes.byteLength,
        url: attachmentPath(stored.id),
      };
    }
    const entry: ChatMessage = {
      id: randomUUID(),
      peerId: sessionId ?? socket.id,
      displayName: displayName ?? 'Guest',
      text: message.text,
      file,
      sentAt: Date.now(),
    };
    const room = currentRoom();
    if (room) {
      room.messages.push(entry);
      if (room.messages.length > 200) {
        room.messages.splice(0, room.messages.length - 200);
      }
    }
    io.to(roomId).emit('chat:message', entry);
  });

  socket.on('chat:edit', (payload) => {
    const edit = normalizeChatEdit(payload);
    const room = currentRoom();
    const { roomId } = socket.data;
    if (!edit || !room || !roomId) {
      return;
    }
    const current = ownChatMessage(room, socket, edit.id);
    if (!current || (edit.text === '' && !current.file)) {
      return;
    }
    const next: ChatMessage = { ...current, text: edit.text, editedAt: Date.now() };
    replaceChatMessage(room, next);
    io.to(roomId).emit('chat:edited', next);
  });

  socket.on('chat:delete', (payload) => {
    const request = normalizeChatDelete(payload);
    const room = currentRoom();
    const { roomId } = socket.data;
    if (!request || !room || !roomId) {
      return;
    }
    const current = ownChatMessage(room, socket, request.id);
    if (!current) {
      return;
    }
    const next: ChatMessage = { ...current, text: '', file: null, deletedAt: Date.now() };
    replaceChatMessage(room, next);
    io.to(roomId).emit('chat:deleted', next);
  });

  socket.on('board:stroke', (stroke) => {
    const room = currentRoom();
    if (room && socket.data.roomId) {
      room.strokes.push(stroke);
      socket.to(socket.data.roomId).emit('board:stroke', stroke);
    }
  });

  socket.on('screen:ink', (draft) => {
    const { roomId } = socket.data;
    const ink = normalizeScreenInk(draft, socket.id);
    if (roomId && ink) {
      socket.to(roomId).emit('screen:ink', ink);
    }
  });

  socket.on('screen:ink-clear', (targetPeerId) => {
    const { roomId } = socket.data;
    if (roomId && typeof targetPeerId === 'string' && targetPeerId !== '') {
      socket.to(roomId).emit('screen:ink-clear', { targetPeerId, peerId: socket.id });
    }
  });

  socket.on('screen:ink-erase', (request) => {
    const { roomId } = socket.data;
    const erase = normalizeInkErase(request);
    if (roomId && erase) {
      socket.to(roomId).emit('screen:ink-erase', { ...erase, peerId: socket.id });
    }
  });

  socket.on('board:file', (draft) => {
    const { roomId, sessionId } = socket.data;
    const room = currentRoom();
    if (!room || !roomId || !draft?.file) {
      return;
    }
    const stored = files.get(draft.file.id);
    if (!stored || stored.roomId !== roomId || stored.uploadedBy !== sessionId) {
      return;
    }
    const file: FileAttachment = {
      id: stored.id,
      name: stored.name,
      mimeType: stored.mimeType,
      size: stored.bytes.byteLength,
      url: attachmentPath(stored.id),
    };
    const entry = normalizeBoardFile(draft, file, socket.id);
    if (!entry) {
      return;
    }
    room.boardFiles.push(entry);
    socket.to(roomId).emit('board:file', entry);
  });

  socket.on('board:remove', (ids) => {
    const room = currentRoom();
    if (room && socket.data.roomId) {
      room.strokes = room.strokes.filter((stroke) => !ids.includes(stroke.id));
      room.boardFiles = room.boardFiles.filter((item) => !ids.includes(item.id));
      room.boardItems = room.boardItems.filter((item) => !ids.includes(item.id));
      socket.to(socket.data.roomId).emit('board:remove', ids);
    }
  });

  socket.on('board:item', (draft) => {
    const room = currentRoom();
    const { roomId } = socket.data;
    if (!room || !roomId) {
      return;
    }
    const existing = room.boardItems.find((item) => item.id === draft?.id);
    if (!existing && room.boardItems.length >= MAX_BOARD_ITEMS) {
      return;
    }
    const item = normalizeBoardItem(draft, existing?.peerId ?? socket.id);
    if (!item) {
      return;
    }
    room.boardItems = upsertById(room.boardItems, item);
    socket.to(roomId).emit('board:item', item);
  });

  socket.on('board:move', (draft) => {
    const room = currentRoom();
    const { roomId } = socket.data;
    const move = normalizeBoardMove(draft);
    if (!room || !roomId || !move) {
      return;
    }
    if (move.kind === 'file') {
      room.boardFiles = applyBoardMove(room.boardFiles, move);
    } else {
      room.boardItems = applyBoardMove(room.boardItems, move);
    }
    socket.to(roomId).emit('board:move', move);
  });

  socket.on('code:update', (update) => {
    const room = currentRoom();
    if (room && socket.data.roomId) {
      Y.applyUpdate(room.code, decodeUpdate(update));
      room.codeEdited = true;
      socket.to(socket.data.roomId).emit('code:update', update);
    }
  });

  // Cursors and selections are presence, not content: relayed, never stored.
  socket.on('code:awareness', (update) => {
    if (socket.data.roomId) {
      socket.to(socket.data.roomId).emit('code:awareness', update);
    }
  });

  socket.on('problem:select', (payload) => {
    const room = currentRoom();
    const { roomId } = socket.data;
    if (!room || !roomId) {
      return;
    }
    const next = applyProblemSelect(room.problem, payload, socket.id, Date.now());
    if (!next) {
      return;
    }
    room.problem = next;
    io.to(roomId).emit('problem:state', normalizeSharedProblem(room.problem));
  });

  socket.on('code:files', (payload) => {
    const room = currentRoom();
    const { roomId } = socket.data;
    if (!room || !roomId) {
      return;
    }
    room.workspaceFiles = normalizeWorkspaceFiles(payload);
    io.to(roomId).emit('code:files', room.workspaceFiles);
  });

  socket.on('code:run', async (payload) => {
    const roomId = socket.data.roomId;
    const runId = `${socket.id}:${randomUUID()}`;
    const displayName = socket.data.displayName ?? 'Guest';
    const accepted = execution.accept(
      payload,
      [`room:${roomId}`, `peer:${socket.id}`],
      Boolean(roomId),
    );

    if (!accepted.ok) {
      socket.emit('code:run:started', {
        runId,
        byPeerId: socket.id,
        byDisplayName: displayName,
        language: (payload as { language?: CodeLanguage })?.language ?? 'javascript',
        stdin: stdinFrom(payload),
      });
      socket.emit('code:run:finished', {
        runId,
        exitCode: null,
        timedOut: false,
        error: REJECTION_MESSAGES[accepted.reason],
      });
      return;
    }

    const { request } = accepted;
    const room = io.to(roomId as string);
    room.emit('code:run:started', {
      runId,
      byPeerId: socket.id,
      byDisplayName: displayName,
      language: request.language,
      stdin: request.stdin,
    });
    try {
      const result = await execution.run(request, (chunk) => {
        room.emit('code:output', { runId, ...chunk });
      });
      const generated = result.files ?? [];
      if (generated.length > 0) {
        const state = currentRoom();
        if (state) {
          state.workspaceFiles = mergeWorkspaceFiles(state.workspaceFiles, generated);
          room.emit('code:files', state.workspaceFiles);
        }
      }
      room.emit('code:run:finished', { runId, ...result, files: generated, error: null });
    } catch (cause) {
      room.emit('code:run:finished', {
        runId,
        exitCode: null,
        timedOut: false,
        error: (cause as Error).message,
      });
    }
  });

  socket.on('assistant:ask', async ({ requestId, question }) => {
    const roomId = socket.data.roomId;
    const room = currentRoom();
    const context = {
      meetingId: roomId ?? '',
      roomId: roomId ?? '',
      question,
      transcript:
        room?.transcript.map((turn) => ({
          displayName: turn.displayName,
          text: turn.text,
          startedAt: turn.startedAt,
        })) ?? [],
      messages:
        room?.messages
          .filter((message) => !message.deletedAt)
          .map((message) => ({ text: message.text, sentAt: message.sentAt })) ?? [],
    };
    const accepted = acceptAssistantAsk(
      context,
      [`room:${roomId}`, `peer:${socket.id}`],
      Boolean(roomId && room),
    );
    if (!accepted.ok) {
      socket.emit('assistant:error', { requestId, error: accepted.error });
      return;
    }
    const events = await runAssistant(assistant, context);
    const target = io.to(roomId as string);
    for (const event of events) {
      if (event.type === 'token') {
        target.emit('assistant:token', { requestId, text: event.text });
      } else if (event.type === 'done') {
        target.emit('assistant:done', { requestId, actions: event.actions });
      } else {
        target.emit('assistant:error', { requestId, error: event.error });
      }
    }
  });

  socket.on('transcript:segment', (payload) => {
    const room = currentRoom();
    const draft = (payload ?? {}) as Partial<TranscriptSegment>;
    const segment = normalizeTranscriptSegment({
      ...draft,
      peerId: socket.id,
      displayName: socket.data.displayName ?? 'Guest',
    });
    if (!room || !socket.data.roomId || !segment) {
      return;
    }
    room.transcript.push(segment);
    io.to(socket.data.roomId).emit('transcript:segment', segment);
  });

  socket.on('signal:offer', ({ targetPeerId, description }) => {
    io.to(targetPeerId).emit('signal:offer', { fromPeerId: socket.id, description });
  });

  socket.on('signal:answer', ({ targetPeerId, description }) => {
    io.to(targetPeerId).emit('signal:answer', { fromPeerId: socket.id, description });
  });

  socket.on('signal:ice', ({ targetPeerId, candidate }) => {
    io.to(targetPeerId).emit('signal:ice', { fromPeerId: socket.id, candidate });
  });

  socket.on('disconnect', async (reason) => {
    const { roomId, waitingFor } = socket.data;
    const waitingRoom = waitingFor ? rooms.get(waitingFor) : undefined;
    if (waitingRoom?.waiting.delete(socket.id)) {
      notifyWaitingList(io, waitingRoom);
    }
    if (!roomId) {
      return;
    }
    if (UNPLANNED_DISCONNECTS.has(reason) && rooms.has(roomId)) {
      const peerId = socket.id;
      const timer = setTimeout(() => {
        if (away.get(peerId)?.timer === timer) {
          void announceLeave(io, roomId, peerId);
        }
      }, RETURN_GRACE_MS);
      (timer as { unref?: () => void }).unref?.();
      away.set(peerId, { roomId, data: { ...socket.data }, timer });
      return;
    }
    await announceLeave(io, roomId, socket.id);
  });
}

export function registerSignalingHandlers(
  io: CollabServer,
  execution = new ExecutionService(createRunnerFromEnv()),
  assistant?: MeetingAssistant,
): void {
  const helper = assistant ?? createMeetingAssistant();
  io.on('connection', (socket) => {
    if (socket.recovered) {
      // Back within the window: same id, same rooms. Nobody was told it left,
      // so there is nothing to announce — just stop the departure clock.
      const seat = away.get(socket.id);
      if (seat) {
        clearTimeout(seat.timer);
        away.delete(socket.id);
      }
    }
    registerSocket(io, socket, execution, helper);
  });
}
