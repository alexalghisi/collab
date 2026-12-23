import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ScreenInk } from '../../src/screenInk/screenInk';
import type { ScreenInkClear } from '../../src/signaling/events';
import { settle, startRoomServer, type RoomServer } from '../../src/testing/roomServer';

describe('drawing over a shared screen', () => {
  let server: RoomServer;
  const roomId = 'ink-room';

  beforeEach(async () => {
    server = await startRoomServer();
  });

  afterEach(async () => {
    await server.stop();
  });

  it('shows a viewer’s mark live to the sharer, stamped with the viewer', async () => {
    const sharer = await server.join('a', 'Ada', roomId);
    const viewer = await server.join('b', 'Linus', roomId);
    const seen: ScreenInk[] = [];
    sharer.channel.on('screen:ink', (ink) => seen.push(ink));

    viewer.channel.emit('screen:ink', {
      id: 'ink-1',
      strokeId: 'stroke-1',
      peerId: 'spoofed',
      targetPeerId: sharer.joined.selfPeerId,
      color: '#ff3b30',
      width: 4,
      points: [0.1, 0.1, 0.5, 0.5],
    });
    await settle();

    expect(seen).toEqual([
      expect.objectContaining({
        id: 'ink-1',
        peerId: viewer.joined.selfPeerId,
        targetPeerId: sharer.joined.selfPeerId,
      }),
    ]);
  });

  it('drops malformed marks and relays a clear', async () => {
    const sharer = await server.join('a', 'Ada', roomId);
    const viewer = await server.join('b', 'Linus', roomId);
    const seen: ScreenInk[] = [];
    const cleared: ScreenInkClear[] = [];
    sharer.channel.on('screen:ink', (ink) => seen.push(ink));
    sharer.channel.on('screen:ink-clear', (payload) => cleared.push(payload));

    viewer.channel.emit('screen:ink', { id: 'x', color: 'javascript:1', points: [] } as never);
    viewer.channel.emit('screen:ink-clear', sharer.joined.selfPeerId);
    await settle();

    expect(seen).toEqual([]);
    expect(cleared).toEqual([
      { targetPeerId: sharer.joined.selfPeerId, peerId: viewer.joined.selfPeerId },
    ]);
  });

  it('relays an eraser stroke stamped with who rubbed it out', async () => {
    const sharer = await server.join('a', 'Ada', roomId);
    const viewer = await server.join('b', 'Linus', roomId);
    const erased: unknown[] = [];
    sharer.channel.on('screen:ink-erase', (payload) => erased.push(payload));

    viewer.channel.emit('screen:ink-erase', { targetPeerId: '', strokeIds: ['x'] });
    viewer.channel.emit('screen:ink-erase', {
      targetPeerId: sharer.joined.selfPeerId,
      strokeIds: ['stroke-1', 'not valid!'],
    });
    await settle();

    expect(erased).toEqual([
      {
        targetPeerId: sharer.joined.selfPeerId,
        strokeIds: ['stroke-1'],
        peerId: viewer.joined.selfPeerId,
      },
    ]);
  });

  it('relays a pasted text and a large picture whole', async () => {
    const sharer = await server.join('a', 'Ada', roomId);
    const viewer = await server.join('b', 'Linus', roomId);
    const seen: ScreenInk[] = [];
    sharer.channel.on('screen:ink', (ink) => seen.push(ink));
    const mark = {
      peerId: '',
      targetPeerId: sharer.joined.selfPeerId,
      color: '#ff3b30',
      width: 3,
      points: [0.2, 0.3],
    };
    const text = { kind: 'text', text: 'int main()', scale: 0.04 } as const;
    const image = {
      kind: 'image',
      src: `data:image/png;base64,${'A'.repeat(690_000)}`,
      scale: 0.4,
    } as const;

    viewer.channel.emit('screen:ink', { ...mark, id: 'n1', strokeId: 's1', note: text });
    viewer.channel.emit('screen:ink', { ...mark, id: 'n2', strokeId: 's2', note: image });
    await settle();

    expect(seen.map((ink) => ink.note)).toEqual([text, image]);
  });
});
