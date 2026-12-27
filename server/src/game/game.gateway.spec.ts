import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import { DEFAULT_MAP_ID, ROOM, WS_PATH, roomQuery, type ServerMessage } from '@snowbattle/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { AppModule } from '../app.module.js';

/** A test player that records every message it receives. */
class TestPlayer {
  readonly received: ServerMessage[] = [];
  readonly socket: WebSocket;

  constructor(url: string) {
    this.socket = new WebSocket(url);
    this.socket.on('message', (raw) => this.received.push(JSON.parse(raw.toString())));
  }

  send(message: unknown): void {
    this.socket.send(typeof message === 'string' ? message : JSON.stringify(message));
  }

  async waitFor(message: unknown): Promise<void> {
    await expect.poll(() => this.received).toContainEqual(message);
  }
}

describe('GameGateway', () => {
  let app: INestApplication;
  let url: string;

  beforeEach(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    await app.listen(0);
    const { port } = app.getHttpServer().address() as AddressInfo;
    url = `ws://localhost:${port}${WS_PATH}`;
  });

  afterEach(async () => {
    await app.close();
  });

  it('welcomes a new player with an id and the map', async () => {
    const player = new TestPlayer(url);
    await player.waitFor({
      event: 'welcome',
      data: { playerId: expect.any(String), mapId: DEFAULT_MAP_ID, yaw: expect.any(Number) },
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

  it('keeps a room apart from other rooms and the open game', async () => {
    const room = (code: string) => new TestPlayer(`${url}?${roomQuery({ code, mapId: 'house', locked: false })}`);
    const outsiders = [new TestPlayer(url), room('00000000')];
    const host = room('abcdefgh');
    await host.waitFor({ event: 'welcome', data: expect.objectContaining({ mapId: 'house' }) });
    // The room already plays a map, so another one in the link changes nothing.
    const friend = new TestPlayer(`${url}?${roomQuery({ code: 'abcdefgh', mapId: 'forest', locked: false })}`);
    await friend.waitFor({ event: 'welcome', data: expect.objectContaining({ mapId: 'house' }) });
    for (const player of [host, friend]) {
      await player.waitFor({ event: 'online', data: { count: 2 } });
      await player.waitFor({
        event: 'snapshot',
        data: expect.objectContaining({ others: [expect.anything()] }),
      });
    }
    for (const player of outsiders) {
      await player.waitFor({ event: 'snapshot', data: expect.objectContaining({ others: [] }) });
      expect(player.received).not.toContainEqual({ event: 'online', data: { count: 2 } });
    }
  });

  it('only lets players with the password into a locked room, also after everyone left', async () => {
    const join = async (password: string, locked = true) => {
      const player = new TestPlayer(`${url}?${roomQuery({ code: 'abcdefgh', mapId: 'forest', locked })}`);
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
    const roomUrl = `${url}?${roomQuery({ code: 'abcdefgh', mapId: 'forest', locked: false })}`;
    const players = Array.from({ length: ROOM.maxPlayers }, () => new TestPlayer(roomUrl));
    for (const player of players) {
      await player.waitFor({ event: 'online', data: { count: ROOM.maxPlayers } });
    }

    const late = new TestPlayer(roomUrl);
    await late.waitFor({ event: 'full', data: {} });
    await expect.poll(() => late.socket.readyState).toBe(WebSocket.CLOSED);
    expect(late.received).toHaveLength(1);

    players[0]!.socket.close();
    await players[1]!.waitFor({ event: 'online', data: { count: ROOM.maxPlayers - 1 } });
    await new TestPlayer(roomUrl).waitFor({ event: 'online', data: { count: ROOM.maxPlayers } });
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
