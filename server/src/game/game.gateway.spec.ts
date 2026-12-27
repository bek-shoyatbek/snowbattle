import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import { DEFAULT_MAP_ID, WS_PATH, type ServerMessage } from '@snowbattle/shared';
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
