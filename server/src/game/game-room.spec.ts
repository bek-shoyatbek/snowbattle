import {
  ADMIN_PATH,
  CHAT,
  LOOKS,
  ROOM,
  WS_PATH,
  roomCode,
  roomQuery,
  type AdminOverview,
  type Mode,
  type ServerMessage,
} from '@snowbattle/shared';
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

  /** Only works for the manager. */
  start(seconds: number | null = 0): void {
    this.send({ event: 'start', data: { seconds } });
  }

  async waitFor(message: unknown): Promise<void> {
    // Longer than the default second, because the first answer on a busy computer is slow.
    await expect.poll(() => this.received, { timeout: 4000 }).toContainEqual(message);
  }
}

describe('rooms', () => {
  let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
  let server: string;
  const adminKey = 'only-for-these-tests';
  /** Two rooms that no other test uses. The first has no password. */
  let code: string;
  let otherCode: string;
  let url: string;
  const named = (name: string) => expect.objectContaining({ name });
  const lobby = (data: object) => ({ event: 'lobby', data: expect.objectContaining(data) });
  const started = { event: 'start', data: { yaw: expect.any(Number) } };
  const newCode = () => roomCode(crypto.getRandomValues(new Uint8Array(8)));
  const roomUrl = (code: string, mapId = 'forest', locked = false, isPublic = false, mode: Mode = 'simple') =>
    `${server}?${roomQuery({ code, mapId, mode, locked, isPublic })}`;

  beforeAll(async () => {
    worker = await unstable_startWorker({
      config: '../wrangler.jsonc',
      bindings: { ADMIN_KEY: { type: 'plain_text', value: adminKey } },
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
      data: { playerId: expect.any(String), mapId: 'forest', mode: 'simple' },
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

    player.send({ event: 'name', data: { name: ' Snow\n Fox ', key: 'a' } });
    friend.send({ event: 'name', data: { name: ' \u200B ', key: 'b' } });
    friend.send({ event: 'name', data: { name: 7, key: 'b' } });
    await friend.waitFor(lobby({ players: [named('Snow Fox'), named('Player 2')] }));

    player.start();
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

  it('shows everyone how players choose to look, but never two in the same coat', async () => {
    const wish = { coat: 5, hatColor: 1, hat: 2, skin: 4 };
    const looking = (...characters: object[]) => characters.map((character) => expect.objectContaining({ character }));
    const players: TestPlayer[] = [];
    for (let i = 0; i < ROOM.maxPlayers; i++) {
      const player = new TestPlayer(url);
      await player.waitFor({ event: 'online', data: { count: i + 1 } });
      player.send({ event: 'character', data: { character: wish } });
      player.send({ event: 'character', data: { character: { ...wish, coat: 99 } } });
      players.push(player);
    }
    const [first] = players as [TestPlayer];
    // Full rooms use every coat, starting with the wish.
    const everyone = looking(...players.map((_, i) => ({ ...wish, coat: (wish.coat + i) % LOOKS.coat.length })));
    await first.waitFor(lobby({ players: everyone }));

    first.start();
    await first.waitFor({ event: 'match', data: expect.objectContaining({ scores: everyone }) });
    // Their own coat is not in the way.
    first.send({ event: 'character', data: { character: { ...wish, hat: 0 } } });
    const changed = [...looking({ ...wish, hat: 0 }), ...everyone.slice(1)];
    await first.waitFor({ event: 'match', data: expect.objectContaining({ scores: changed }) });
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
    await first.waitFor(lobby({ players: [named('Player 1')] }));
    first.start();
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
      host.start();
      await player.waitFor({
        event: 'snapshot',
        data: expect.objectContaining({ others: [expect.anything()] }),
      });
    }
    expect(outsider.received).not.toContainEqual(started);
    outsider.start();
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

  it('turns a player away when the room fills up while they type the password', async () => {
    const players = Array.from({ length: ROOM.maxPlayers + 1 }, () => new TestPlayer(roomUrl(otherCode, 'forest', true)));
    for (const player of players) await player.waitFor({ event: 'locked', data: { wrong: false } });
    for (const player of players) player.send({ event: 'join', data: { password: 'snow' } });
    const closed = () => players.filter(({ socket }) => socket.readyState === WebSocket.CLOSED);
    await expect.poll(() => closed().length).toBe(1);
    expect(closed()[0]!.received).toContainEqual({ event: 'full', data: {} });
  });

  /** Waits for the lobby with this many players, and returns who can start. */
  const managerSeenBy = async (player: TestPlayer, count: number) => {
    const last = () => {
      const message = player.received.findLast(({ event }) => event === 'lobby');
      return message?.event === 'lobby' ? message.data : undefined;
    };
    await expect.poll(() => last()?.players.length).toBe(count);
    const { players, managerId } = last()!;
    return players.find(({ id }) => id === managerId)!.name;
  };
  const enter = async (name: string, key = name) => {
    const player = new TestPlayer(url);
    await player.waitFor({ event: 'welcome', data: expect.anything() });
    player.send({ event: 'name', data: { name, key } });
    await player.waitFor(lobby({ players: expect.arrayContaining([named(name)]) }));
    return player;
  };

  it('only lets the manager start, and lets late players into the match', async () => {
    const host = await enter('Host');
    const guest = await enter('Guest');
    expect(await managerSeenBy(guest, 2)).toBe('Host');
    guest.start();
    guest.send({ event: 'ping', data: {} });
    await guest.waitFor({ event: 'pong', data: {} });
    expect(host.received).not.toContainEqual(started);

    host.start();
    await host.waitFor(started);
    await guest.waitFor(started);
    const late = new TestPlayer(url);
    await late.waitFor(started);
    expect(late.received.map(({ event }) => event)).not.toContain('lobby');
  });

  it('starts by itself when the timer runs out, unless the manager stops it', async () => {
    const host = await enter('Host');
    const guest = await enter('Guest');
    host.start(1);
    await guest.waitFor(lobby({ startsIn: expect.any(Number) }));
    host.start(null);
    await expect.poll(() => guest.received.at(-1)).toEqual(lobby({ startsIn: null }));
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(guest.received).not.toContainEqual(started);

    host.start(1);
    await expect.poll(() => guest.received, { timeout: 3000 }).toContainEqual(started);
  });

  it('passes the manager role on, and gives it back to the creator', async () => {
    const host = await enter('Host');
    const guest = await enter('Guest');
    const third = await enter('Third');
    host.socket.close();
    expect(await managerSeenBy(third, 2)).toBe('Guest');
    const back = await enter('Host');
    expect(await managerSeenBy(back, 3)).toBe('Host');

    // The room also knows its creator after everyone has left, such as to send the link on a phone.
    for (const player of [guest, third, back]) player.socket.close();
    await expect.poll(() => back.socket.readyState).toBe(WebSocket.CLOSED);
    const early = await enter('Guest');
    expect(await managerSeenBy(early, 1)).toBe('Guest');
    await enter('Host');
    expect(await managerSeenBy(early, 2)).toBe('Host');
  });

  it('lets only the creator delete the room, which sends everyone away for good', async () => {
    const closed = { event: 'closed', data: {} };
    const listed = (count: number) => ({
      event: 'rooms',
      data: { rooms: count ? [expect.objectContaining({ code, players: count })] : [] },
    });
    url = roomUrl(code, 'forest', false, true);
    const visitor = new TestPlayer(server);
    const host = await enter('Host');
    const guest = await enter('Guest');
    await visitor.waitFor(listed(2));
    await host.waitFor({ event: 'creator', data: {} });
    host.start();
    await guest.waitFor(started);
    // The right does not move on with the manager role.
    host.socket.close();
    await guest.waitFor({ event: 'online', data: { count: 1 } });
    guest.send({ event: 'close', data: {} });
    guest.send({ event: 'ping', data: {} });
    await guest.waitFor({ event: 'pong', data: {} });
    expect(guest.received.map(({ event }) => event)).not.toContain('creator');
    expect(guest.received).not.toContainEqual(closed);

    const back = new TestPlayer(url);
    await back.waitFor(started);
    back.send({ event: 'name', data: { name: 'Host', key: 'Host' } });
    await back.waitFor({ event: 'creator', data: {} });
    visitor.received.length = 0;
    back.send({ event: 'close', data: {} });
    for (const player of [back, guest]) {
      await player.waitFor(closed);
      await expect.poll(() => player.socket.readyState).toBe(WebSocket.CLOSED);
    }
    await visitor.waitFor(listed(0));

    const late = new TestPlayer(url);
    await late.waitFor(closed);
    await expect.poll(() => late.socket.readyState).toBe(WebSocket.CLOSED);
    expect(late.received).toEqual([closed]);
  });

  const admin = async (path = '', method = 'GET', key = adminKey) =>
    fetch(new URL(ADMIN_PATH + path, await worker.url), { method, headers: { Authorization: `Bearer ${key}` } });
  const overview = async () => (await (await admin()).json()) as AdminOverview;
  const adminRoom = async () => (await overview()).rooms.find((room) => room.code === code);

  it('does nothing for the admin panel without the right key', async () => {
    const host = await enter('Host');
    const { id } = (await adminRoom())!.players[0]!;
    for (const key of ['', 'wrong', `${adminKey} `.repeat(2), adminKey.slice(1)]) {
      expect((await admin('', 'GET', key)).status).toBe(401);
      expect((await admin(`/rooms/${code}`, 'DELETE', key)).status).toBe(401);
      expect((await admin(`/rooms/${code}/players/${id}`, 'DELETE', key)).status).toBe(401);
    }
    expect((await fetch(new URL(ADMIN_PATH, await worker.url))).status).toBe(401);
    expect((await admin('/rooms', 'DELETE')).status).toBe(404);
    host.send({ event: 'ping', data: {} });
    await host.waitFor({ event: 'pong', data: {} });
    expect((await adminRoom())!.players).toEqual([{ id, name: 'Host' }]);
  });

  it('lets the admin see a private room, remove a player for good and close it', async () => {
    const host = await enter('Host');
    const guest = await enter('Guest');
    const room = (await adminRoom())!;
    expect(room).toMatchObject({ mapId: 'forest', isPublic: false, locked: false, playing: false, bots: 0 });
    expect(room.players.map(({ name }) => name)).toEqual(['Host', 'Guest']);

    const removed = { event: 'removed', data: {} };
    const { id } = room.players[1]!;
    expect((await admin(`/rooms/${code}/players/${id}`, 'DELETE')).status).toBe(204);
    await guest.waitFor(removed);
    await expect.poll(() => guest.socket.readyState).toBe(WebSocket.CLOSED);
    const again = new TestPlayer(url);
    await again.waitFor({ event: 'welcome', data: expect.anything() });
    again.send({ event: 'name', data: { name: 'Other name', key: 'Guest' } });
    await again.waitFor(removed);
    expect((await adminRoom())!.players.map(({ name }) => name)).toEqual(['Host']);
    expect(host.received).not.toContainEqual(removed);

    expect((await admin(`/rooms/${code}`, 'DELETE')).status).toBe(204);
    await host.waitFor({ event: 'closed', data: {} });
    expect(await adminRoom()).toBeUndefined();
  });

  it('counts players once a day, and rooms, matches and time', async () => {
    const today = async () => (await overview()).days.at(-1)!;
    await enter('Someone');
    const before = await today();
    code = otherCode;
    url = roomUrl(code);
    const host = await enter('Someone');
    const guest = await enter('Never seen');
    host.start();
    await guest.waitFor({ event: 'snapshot', data: expect.anything() });
    await new Promise((resolve) => setTimeout(resolve, 500));
    for (const { socket } of [host, guest]) socket.close();
    await expect.poll(adminRoom).toBeUndefined();

    const after = await today();
    expect(after.players - before.players).toBe(1);
    expect(after.rooms - before.rooms).toBe(1);
    expect(after.matches - before.matches).toBe(1);
    // The two names and the start. Other tests' players may still send something.
    expect(after.messages - before.messages).toBeGreaterThanOrEqual(3);
    expect(after.awakeMs - before.awakeMs).toBeGreaterThan(400);
    expect(after.playedMs - before.playedMs).toBeGreaterThan(1.5 * (after.awakeMs - before.awakeMs));
    expect(after.peak).toBeGreaterThanOrEqual(2);
  });

  it('adds bots for the manager only, and they make room for people', async () => {
    const host = await enter('Host');
    const guest = await enter('Guest');
    const setBots = (player: TestPlayer, count: unknown) => player.send({ event: 'bots', data: { count } });
    const bots = (event: 'lobby' | 'match') => () => {
      const message = host.received.findLast((one) => one.event === event);
      const players = message?.event === 'lobby' ? message.data.players : message?.event === 'match' ? message.data.scores : [];
      return players.filter(({ bot }) => bot).length;
    };
    setBots(guest, 3);
    for (const count of [-1, 0.5, ROOM.maxBots + 1, '1', undefined]) setBots(host, count);
    host.send({ event: 'ping', data: {} });
    await host.waitFor({ event: 'pong', data: {} });
    expect(bots('lobby')()).toBe(0);

    setBots(host, ROOM.maxBots);
    await expect.poll(bots('lobby')).toBe(ROOM.maxPlayers - 2);
    host.send({ event: 'bots', data: { count: ROOM.maxBots, level: 'hard' } });
    host.send({ event: 'bots', data: { count: ROOM.maxBots, level: 'godlike' } });
    // A page from before there were levels sends none, which keeps the one that is set.
    setBots(host, 1);
    await expect.poll(bots('lobby')).toBe(1);
    expect(host.received.at(-1)).toEqual(lobby({ botLevel: 'hard' }));
    setBots(host, ROOM.maxBots);
    // They are not counted as people.
    expect(host.received.findLast(({ event }) => event === 'online')).toEqual({ event: 'online', data: { count: 2 } });
    const third = await enter('Third');
    await expect.poll(bots('lobby')).toBe(ROOM.maxPlayers - 3);

    host.start();
    await expect.poll(bots('match')).toBe(ROOM.maxPlayers - 3);
    const late = new TestPlayer(url);
    await late.waitFor(started);
    await expect.poll(bots('match')).toBe(ROOM.maxPlayers - 4);
    late.socket.close();
    await expect.poll(bots('match')).toBe(ROOM.maxPlayers - 3);

    // Without people the match ends, so that bots never play on their own.
    for (const { socket } of [host, guest, third]) socket.close();
    await expect.poll(() => host.socket.readyState).toBe(WebSocket.CLOSED);
    const back = await enter('Host');
    expect(back.received).not.toContainEqual(started);
  });

  it('passes chat on to everyone in the room, before and during a match', async () => {
    const host = await enter('Host');
    const guest = await enter('Guest');
    const said = (name: string, text: string) => ({
      event: 'chat',
      data: { playerId: expect.any(String), name, coat: expect.any(Number), text },
    });
    const say = (player: TestPlayer, text: unknown) => player.send({ event: 'chat', data: { text } });
    const outsider = new TestPlayer(roomUrl(otherCode));
    await outsider.waitFor({ event: 'online', data: { count: 1 } });

    // Not valid, or from someone who hasn't said who they are.
    for (const text of ['', ' \u200B ', 5, 'a'.repeat(5000)]) say(host, text);
    const nameless = new TestPlayer(url);
    await nameless.waitFor({ event: 'online', data: { count: 3 } });
    say(nameless, 'who am I');

    say(host, ' hi \n all ');
    for (const player of [host, guest, nameless]) await player.waitFor(said('Host', 'hi all'));
    host.start();
    await guest.waitFor(started);
    say(guest, 'got you');
    await host.waitFor(said('Guest', 'got you'));

    const chats = (player: TestPlayer) => player.received.filter(({ event }) => event === 'chat');
    expect(chats(host)).toHaveLength(2);
    expect(chats(outsider)).toHaveLength(0);
  });

  it('stops a player from flooding the chat, but not the others', async () => {
    const host = await enter('Host');
    const guest = await enter('Guest');
    for (let i = 0; i < CHAT.burst * 3; i++) host.send({ event: 'chat', data: { text: `spam ${i}` } });
    host.send({ event: 'ping', data: {} });
    await host.waitFor({ event: 'pong', data: {} });
    guest.send({ event: 'chat', data: { text: 'stop' } });
    await host.waitFor({ event: 'chat', data: expect.objectContaining({ text: 'stop' }) });
    expect(host.received.filter(({ event }) => event === 'chat')).toHaveLength(CHAT.burst + 1);
  });

  it('answers a ping and ignores invalid messages', async () => {
    const player = new TestPlayer(url);
    await player.waitFor({ event: 'online', data: { count: 1 } });
    player.received.length = 0;

    player.send('not json');
    player.send({ event: 'unknown', data: {} });
    for (const seconds of [-1, 0.5, 1000, '0', undefined]) player.send({ event: 'start', data: { seconds } });
    player.send({ event: 'ping', data: {} });

    await player.waitFor({ event: 'pong', data: {} });
    expect(player.received).toEqual([{ event: 'pong', data: {} }]);
  });

  it('moves a player and shows it to the others', async () => {
    const runner = new TestPlayer(url);
    const watcher = new TestPlayer(url);
    await runner.waitFor({ event: 'online', data: { count: 2 } });
    for (const player of [runner, watcher]) player.start();
    await runner.waitFor(started);

    const step = { forward: 1, right: 0, jump: false, yaw: 1, pitch: 0.5, throwing: false, reload: false };
    runner.send({ event: 'input', data: { steps: [{ ...step, seq: 1, forward: 5 }] } });
    runner.send({ event: 'input', data: { steps: [{ ...step, seq: 2 }, { ...step, seq: 3, crouch: true }] } });

    await runner.waitFor({ event: 'snapshot', data: expect.objectContaining({ lastSeq: 3 }) });
    await watcher.waitFor({
      event: 'snapshot',
      data: expect.objectContaining({
        others: [expect.objectContaining({ yaw: 1, pitch: 0.5, crouching: true })],
      }),
    });
  });
});
