import { randomUUID } from 'node:crypto';
import { Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
} from '@nestjs/websockets';
import { DEFAULT_MAP_ID, WS_PATH, findMap, type ServerMessage } from '@snowbattle/shared';
import { WebSocket } from 'ws';
import { parseInput, parsePing } from './parse-message.js';
import { World } from './world.js';

const UPDATES_PER_SECOND = 30;

@WebSocketGateway({ path: WS_PATH })
export class GameGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(GameGateway.name);
  private readonly players = new Map<WebSocket, string>();
  private readonly world = createWorld();
  private timer?: NodeJS.Timeout;
  private lastUpdate = 0;
  /** The match as last sent, because only changes are sent. */
  private sentMatch = '';

  onModuleInit(): void {
    this.logger.log(`Playing on "${this.world.map.name}"`);
    this.lastUpdate = performance.now();
    this.timer = setInterval(() => this.update(), 1000 / UPDATES_PER_SECOND);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  handleConnection(socket: WebSocket): void {
    const playerId = randomUUID();
    this.players.set(socket, playerId);
    const { yaw } = this.world.addPlayer(playerId);
    this.logger.log(`Player ${playerId} connected`);

    this.send(socket, { event: 'welcome', data: { playerId, mapId: this.world.map.id, yaw } });
    this.broadcastOnline();
  }

  handleDisconnect(socket: WebSocket): void {
    const playerId = this.players.get(socket);
    if (!playerId) return;
    this.players.delete(socket);
    this.world.removePlayer(playerId);
    this.logger.log(`Player ${playerId} disconnected`);
    this.broadcastOnline();
  }

  @SubscribeMessage('ping')
  handlePing(@MessageBody() body: unknown): ServerMessage | undefined {
    const ping = parsePing(body);
    return ping && { event: 'pong', data: ping };
  }

  @SubscribeMessage('input')
  handleInput(@ConnectedSocket() socket: WebSocket, @MessageBody() body: unknown): void {
    const playerId = this.players.get(socket);
    const input = parseInput(body);
    if (playerId && input) this.world.receive(playerId, input.steps);
  }

  private update(): void {
    const now = performance.now();
    this.world.advance((now - this.lastUpdate) / 1000);
    this.lastUpdate = now;

    for (const [socket, playerId] of this.players) {
      const data = this.world.snapshotFor(playerId, now);
      if (data) this.send(socket, { event: 'snapshot', data });
    }

    const match = this.world.match();
    const text = JSON.stringify(match);
    if (text === this.sentMatch) return;
    this.sentMatch = text;
    for (const socket of this.players.keys()) this.send(socket, { event: 'match', data: match });
  }

  private broadcastOnline(): void {
    for (const socket of this.players.keys()) {
      this.send(socket, { event: 'online', data: { count: this.players.size } });
    }
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }
}

function createWorld(): World {
  const id = process.env.MAP ?? DEFAULT_MAP_ID;
  const map = findMap(id);
  if (!map) throw new Error(`There is no map called "${id}"`);
  return new World(map);
}
