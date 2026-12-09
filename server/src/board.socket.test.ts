import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BoardItem, BoardMove } from '../../src/signaling/events';
import { settle, startRoomServer, type RoomServer } from '../../src/testing/roomServer';

const text: BoardItem = {
  id: 'text-1',
  peerId: 'spoofed',
  kind: 'text',
  x: 0.2,
  y: 0.2,
  w: 0.3,
  h: 0.1,
  color: '#111827',
  text: 'f(n) = f(n - 1) + f(n - 2)',
  fontSize: 22,
  strokeWidth: 3,
  flipX: false,
  flipY: false,
};

describe('the shared whiteboard', () => {
  let server: RoomServer;
  const roomId = 'board-room';

  beforeEach(async () => {
    server = await startRoomServer();
  });

  afterEach(async () => {
    await server.stop();
  });

  it('shows text one person adds to the other, and to whoever joins later', async () => {
    const host = await server.join('a', 'Ada', roomId);
    const guest = await server.join('b', 'Linus', roomId);
    const seen: BoardItem[] = [];
    host.channel.on('board:item', (item) => seen.push(item));

    guest.channel.emit('board:item', text);
    await settle();

    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      id: 'text-1',
      text: text.text,
      peerId: guest.joined.selfPeerId,
    });

    const late = await server.join('c', 'Grace', roomId);
    expect(late.joined.boardItems).toHaveLength(1);
  });

  it('lets anyone edit the text and keeps one copy', async () => {
    const host = await server.join('a', 'Ada', roomId);
    const guest = await server.join('b', 'Linus', roomId);
    const seen: BoardItem[] = [];
    guest.channel.on('board:item', (item) => seen.push(item));
    guest.channel.emit('board:item', text);
    await settle();

    host.channel.emit('board:item', { ...text, text: 'edited by Ada' });
    await settle();

    expect(seen.at(-1)).toMatchObject({ text: 'edited by Ada', peerId: guest.joined.selfPeerId });
    const late = await server.join('c', 'Grace', roomId);
    expect(late.joined.boardItems).toEqual([expect.objectContaining({ text: 'edited by Ada' })]);
  });

  it('moves and resizes an item for everyone', async () => {
    const host = await server.join('a', 'Ada', roomId);
    const guest = await server.join('b', 'Linus', roomId);
    const moves: BoardMove[] = [];
    host.channel.on('board:move', (move) => moves.push(move));
    guest.channel.emit('board:item', text);
    await settle();

    guest.channel.emit('board:move', {
      id: 'text-1',
      kind: 'item',
      x: 0.5,
      y: 0.6,
      w: 0.4,
      h: 0.2,
    });
    await settle();

    expect(moves).toEqual([{ id: 'text-1', kind: 'item', x: 0.5, y: 0.6, w: 0.4, h: 0.2 }]);
    const late = await server.join('c', 'Grace', roomId);
    expect(late.joined.boardItems?.[0]).toMatchObject({ x: 0.5, y: 0.6, w: 0.4, h: 0.2 });
  });

  it('removes an item for everyone', async () => {
    const host = await server.join('a', 'Ada', roomId);
    const guest = await server.join('b', 'Linus', roomId);
    const removed: string[][] = [];
    host.channel.on('board:remove', (ids) => removed.push(ids));
    guest.channel.emit('board:item', text);
    await settle();

    guest.channel.emit('board:remove', ['text-1']);
    await settle();

    expect(removed).toEqual([['text-1']]);
    const late = await server.join('c', 'Grace', roomId);
    expect(late.joined.boardItems).toEqual([]);
  });

  it('ignores an item that is not a known shape', async () => {
    const host = await server.join('a', 'Ada', roomId);
    const guest = await server.join('b', 'Linus', roomId);
    const seen: BoardItem[] = [];
    host.channel.on('board:item', (item) => seen.push(item));

    guest.channel.emit('board:item', { ...text, kind: 'script' } as unknown as BoardItem);
    await settle();

    expect(seen).toEqual([]);
  });
});
