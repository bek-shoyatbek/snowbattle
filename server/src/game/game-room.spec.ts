import { ROOM, WS_PATH, roomCode, roomQuery, type Mode, type ServerMessage } from '@snowbattle/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { unstable_startWorker } from 'wrangler';
import { WebSocket } from 'ws';

/** A test player that records every message it receives. */
class TestPlayer {
  static readonly all: TestPlayer[] = [];
  readonly received: ServerMessage[] = [];
  readonly socket: WebSocket;

  constructor(url: string) {
    TestPlayer.all.push(this);
    this.socket = new WebSocket(url);
    this.socket.on('message', (raw) => this.received.push(JSON.parse(raw.toString())));
    // A test may end while a player still connects. Real problems show up in `waitFor`.
    this.socket.on('error', () => {});
  }

  send(message: unknown): void {
    this.socket.send(typeof message === 'string' ? message : JSON.stringify(message));
  }

  async waitFor(message: unknown): Promise<void> {
    // Longer than the default second, because the first answer on a busy computer is slow.
    await expect.poll(() => this.received, { timeout: 4000 }).toContainEqual(message);
  }
}

describe('rooms', () => {
  let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
  let server: string;
  /** Two rooms that no other test uses. The first has no password. */
  let code: string;
  let otherCode: string;
  let url: string;
  const newCode = () => roomCode(crypto.getRandomValues(new Uint8Array(8)));
  const roomUrl = (code: string, mapId = 'forest', locked = false, isPublic = false, mode: Mode = 'simple') =>
    `${server}?${roomQuery({ code, mapId, mode, locked, isPublic })}`;

  beforeAll(async () => {
    worker = await unstable_startWorker({
      config: '../wrangler.jsonc',
      dev: { server: { port: 0 }, inspector: false, persist: false, logLevel: 'error' },
    });
    server = new URL(WS_PATH, await worker.url).href.replace('http', 'ws');
  }, 30_000);

  afterAll(() => worker.dispose());

  beforeEach(() => {
    code = newCode();
    otherCode = newCode();
    url = roomUrl(code);
  });

  afterEach(() => {
    for (const { socket } of TestPlayer.all.splice(0)) socket.terminate();
  });

  it('welcomes a new player with an id and the map', async () => {
    const player = new TestPlayer(url);
    await player.waitFor({
      event: 'welcome',
      data: { playerId: expect.any(String), mapId: 'forest', mode: 'simple', yaw: expect.any(Number) },
    });
  });

  it('shows the main page which public rooms are open, and never the others', async () => {
    const list = (...rooms: unknown[]) => ({ event: 'rooms', data: { rooms } });
    const visitor = new TestPlayer(server);
    await visitor.waitFor(list());

    const hidden = new TestPlayer(url);
    await hidden.waitFor({ event: 'online', data: { count: 1 } });
    // Adding `public` to the link does not list a room that is already private.
    const sneaky = new TestPlayer(roomUrl(code, 'forest', false, true));
    await sneaky.waitFor({ event: 'online', data: { count: 2 } });

    const host = new TestPlayer(roomUrl(otherCode, 'house', false, true, 'gun'));
    await visitor.waitFor(list({ code: otherCode, mapId: 'house', mode: 'gun', players: 1 }));
    const guest = new TestPlayer(roomUrl(otherCode, 'house', false, true));
    await visitor.waitFor(list({ code: otherCode, mapId: 'house', mode: 'gun', players: 2 }));
    // The first player's link decides the mode, like the map.
    await guest.waitFor({ event: 'welcome', data: expect.objectContaining({ mode: 'gun' }) });

    visitor.received.length = 0;
    host.socket.close();
    guest.socket.close();
    await visitor.waitFor(list());
    expect(JSON.stringify(visitor.received)).not.toContain(code);
  });

  it('lists the right number of players when many join at once', async () => {
    const visitor = new TestPlayer(server);
    const link = roomUrl(code, 'forest', false, true);
    for (let i = 0; i < ROOM.maxPlayers; i++) new TestPlayer(link);
    const listed = () => {
      const last = visitor.received.findLast(({ event }) => event === 'rooms');
      return last?.event === 'rooms' && last.data.rooms.find((room) => room.code === code)?.players;
    };
    await expect.poll(listed).toBe(ROOM.maxPlayers);
  });

  it('shows everyone the names that players send, cleaned up', async () => {
    const player = new TestPlayer(url);
    await player.waitFor({ event: 'online', data: { count: 1 } });
    const friend = new TestPlayer(url);
    await player.waitFor({ event: 'online', data: { count: 2 } });

    player.send({ event: 'name', data: { name: ' Snow\n Fox ' } });
    friend.send({ event: 'name', data: { name: ' \u200B ' } });
    friend.send({ event: 'name', data: { name: 7 } });
    await friend.waitFor({
      event: 'match',
      data: expect.objectContaining({
        scores: [
          expect.objectContaining({ name: 'Snow Fox' }),
          expect.objectContaining({ name: 'Player 2' }),
        ],
      }),
    });
  });

  it('shows everyone how players choose to look', async () => {
    const player = new TestPlayer(url);
    await player.waitFor({ event: 'online', data: { count: 1 } });
    const friend = new TestPlayer(url);
    await player.waitFor({ event: 'online', data: { count: 2 } });

    const character = { coat: 3, hatColor: 1, hat: 2, skin: 4 };
    player.send({ event: 'character', data: { character } });
    player.send({ event: 'character', data: { character: { ...character, coat: 99 } } });
    friend.send({ event: 'character', data: { character } });
    await friend.waitFor({
      event: 'match',
      data: expect.objectContaining({
        scores: [
          expect.objectContaining({ character }),
          expect.objectContaining({ character: { ...character, coat: 4 } }),
        ],
      }),
    });
  });

  it('tells everyone how many players are online', async () => {
    const first = new TestPlayer(url);
    await first.waitFor({ event: 'online', data: { count: 1 } });

    const second = new TestPlayer(url);
    await first.waitFor({ event: 'online', data: { count: 2 } });
    await second.waitFor({ event: 'online', data: { count: 2 } });

    first.received.length = 0;
    second.socket.close();
    await first.waitFor({ event: 'online', data: { count: 1 } });
  });

  it('tells everyone the score, also when someone joins later', async () => {
    const first = new TestPlayer(url);
    const names = (...list: string[]) => ({
      event: 'match',
      data: expect.objectContaining({
        over: false,
        scores: list.map((name) => expect.objectContaining({ name, points: 0 })),
      }),
    });
    await first.waitFor(names('Player 1'));
    const second = new TestPlayer(url);
    await first.waitFor(names('Player 1', 'Player 2'));
    await second.waitFor(names('Player 1', 'Player 2'));
  });

  it('keeps rooms apart', async () => {
    const outsider = new TestPlayer(url);
    const host = new TestPlayer(roomUrl(otherCode, 'house'));
    await host.waitFor({ event: 'welcome', data: expect.objectContaining({ mapId: 'house' }) });
    // The room already plays a map, so another one in the link changes nothing.
    const friend = new TestPlayer(roomUrl(otherCode, 'forest'));
    await friend.waitFor({ event: 'welcome', data: expect.objectContaining({ mapId: 'house' }) });
    for (const player of [host, friend]) {
      await player.waitFor({ event: 'online', data: { count: 2 } });
      await player.waitFor({
        event: 'snapshot',
        data: expect.objectContaining({ others: [expect.anything()] }),
      });
    }
    await outsider.waitFor({ event: 'snapshot', data: expect.objectContaining({ others: [] }) });
    expect(outsider.received).not.toContainEqual({ event: 'online', data: { count: 2 } });
  });

  it('only lets players with the password into a locked room, also after everyone left', async () => {
    const join = async (password: string, locked = true) => {
      const player = new TestPlayer(roomUrl(otherCode, 'forest', locked));
      await player.waitFor({ event: 'locked', data: { wrong: false } });
      player.send({ event: 'join', data: { password } });
      return player;
    };
    const welcome = { event: 'welcome', data: expect.anything() };
    const wrong = { event: 'locked', data: { wrong: true } };

    const host = await join('snow');
    await host.waitFor(welcome);
    // Taking `locked` out of the link does not help, and a second try needs a new connection.
    const stranger = await join('ice', false);
    await stranger.waitFor(wrong);
    stranger.send({ event: 'join', data: { password: 'snow' } });
    const friend = await join('snow');
    await friend.waitFor({ event: 'online', data: { count: 2 } });
    expect(stranger.received).not.toContainEqual(welcome);

    host.socket.close();
    await friend.waitFor({ event: 'online', data: { count: 1 } });
    friend.socket.close();
    await expect.poll(() => friend.socket.readyState).toBe(WebSocket.CLOSED);
    await (await join('ice')).waitFor(wrong);
    await (await join('snow')).waitFor({ event: 'online', data: { count: 1 } });
  });

  it('turns players away from a full room until someone leaves', async () => {
    const players = Array.from({ length: ROOM.maxPlayers }, () => new TestPlayer(url));
    for (const player of players) {
      await player.waitFor({ event: 'online', data: { count: ROOM.maxPlayers } });
    }

    const late = new TestPlayer(url);
    await late.waitFor({ event: 'full', data: {} });
    await expect.poll(() => late.socket.readyState).toBe(WebSocket.CLOSED);
    expect(late.received).toHaveLength(1);

    // It already saw this count while the room filled up.
    players[1]!.received.length = 0;
    players[0]!.socket.close();
    await players[1]!.waitFor({ event: 'online', data: { count: ROOM.maxPlayers - 1 } });
    await new TestPlayer(url).waitFor({ event: 'online', data: { count: ROOM.maxPlayers } });
  });

  it('answers a ping and ignores invalid messages', async () => {
    const player = new TestPlayer(url);
    await player.waitFor({ event: 'online', data: { count: 1 } });
    player.received.length = 0;

    player.send('not json');
    player.send({ event: 'ping', data: { sentAt: 'soon' } });
    player.send({ event: 'ping' });
    player.send({ event: 'unknown', data: {} });
    player.send({ event: 'ping', data: { sentAt: 42 } });

    await player.waitFor({ event: 'pong', data: { sentAt: 42 } });
    expect(player.received.filter(({ event }) => event !== 'snapshot' && event !== 'match')).toHaveLength(1);
  });

  it('moves a player and shows it to the others', async () => {
    const runner = new TestPlayer(url);
    const watcher = new TestPlayer(url);
    await runner.waitFor({ event: 'online', data: { count: 2 } });

    const step = { forward: 1, right: 0, jump: false, yaw: 1, pitch: 0.5, throwing: false, reload: false };
    runner.send({ event: 'input', data: { steps: [{ ...step, seq: 1, forward: 5 }] } });
    runner.send({ event: 'input', data: { steps: [{ ...step, seq: 2 }, { ...step, seq: 3 }] } });

    await runner.waitFor({ event: 'snapshot', data: expect.objectContaining({ lastSeq: 3 }) });
    await watcher.waitFor({
      event: 'snapshot',
      data: expect.objectContaining({
        others: [expect.objectContaining({ yaw: 1, pitch: 0.5 })],
      }),
    });
  });
});
