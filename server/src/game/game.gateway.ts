import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
} from '@nestjs/websockets';
import {
  DEFAULT_MAP_ID,
  ROOM,
  WS_PATH,
  findMap,
  readRoom,
  type GameMap,
  type Room,
  type ServerMessage,
} from '@snowbattle/shared';
import { WebSocket } from 'ws';
import { parseInput, parseJoin, parsePing } from './parse-message.js';
import { World } from './world.js';

const UPDATES_PER_SECOND = 30;
/** Players whose browser stays silent for one to two of these are gone, such as a phone that went to sleep. */
const CHECK_EVERY_MS = 10_000;
/**
 * How long an empty room keeps its password.
 * shortcut: passwords are only in memory. After this, or a restart, the first
 * player to return sets it again. Store them if rooms have to last longer.
 */
const KEEP_PASSWORD_MS = 24 * 60 * 60 * 1000;

/** One running game, which is the open one or a room. It exists while someone is in it, or longer with a password. */
interface Game {
  /** The room code, or undefined for the open game. */
  code: string | undefined;
  /** Set by the first player, or empty when anyone with the link can join. */
  password: string;
  world: World;
  players: Map<WebSocket, string>;
  /** The match as last sent, because only changes are sent. */
  sentMatch: string;
  /** When the last player left. */
  emptySince: number;
}

@WebSocketGateway({ path: WS_PATH })
export class GameGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(GameGateway.name);
  private readonly openMap = findOpenMap();
  /** By room code. */
  private readonly games = new Map<string | undefined, Game>();
  /** The game each player is in. */
  private readonly gameOf = new Map<WebSocket, Game>();
  /** Who still has to send the password, and for which room. */
  private readonly asked = new Map<WebSocket, Room>();
  /** Who answered since the last check. */
  private readonly awake = new WeakSet<WebSocket>();
  private timer?: NodeJS.Timeout;
  private checkTimer?: NodeJS.Timeout;
  private lastUpdate = 0;

  onModuleInit(): void {
    this.logger.log(`The open game is on "${this.openMap.name}"`);
    this.lastUpdate = performance.now();
    this.timer = setInterval(() => this.update(), 1000 / UPDATES_PER_SECOND);
    this.checkTimer = setInterval(() => {
      this.dropSilent();
      this.forgetEmptyRooms();
    }, CHECK_EVERY_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
    clearInterval(this.checkTimer);
  }

  handleConnection(socket: WebSocket, { url = '' }: IncomingMessage): void {
    const room = readRoom(new URLSearchParams(url.split('?')[1]));
    if (room && (room.locked || this.games.get(room.code)?.password)) {
      this.asked.set(socket, room);
      this.send(socket, { event: 'locked', data: { wrong: false } });
      return;
    }
    this.enter(socket, room, '');
  }

  @SubscribeMessage('join')
  handleJoin(@ConnectedSocket() socket: WebSocket, @MessageBody() body: unknown): void {
    const room = this.asked.get(socket);
    const join = parseJoin(body);
    if (!room || !join) return;
    this.asked.delete(socket);
    this.enter(socket, room, join.password);
  }

  private enter(socket: WebSocket, room: Room | undefined, password: string): void {
    const game = this.games.get(room?.code) ?? this.startGame(room, password);
    if (game.password !== password) {
      this.send(socket, { event: 'locked', data: { wrong: true } });
      return;
    }
    if (room && game.players.size >= ROOM.maxPlayers) {
      this.send(socket, { event: 'full', data: {} });
      socket.close();
      return;
    }

    const playerId = randomUUID();
    this.gameOf.set(socket, game);
    game.players.set(socket, playerId);
    this.awake.add(socket);
    socket.on('pong', () => this.awake.add(socket));
    const { yaw } = game.world.addPlayer(playerId);
    this.logger.log(`Player ${playerId} connected`);

    this.send(socket, { event: 'welcome', data: { playerId, mapId: game.world.map.id, yaw } });
    this.broadcastOnline(game);
  }

  handleDisconnect(socket: WebSocket): void {
    this.asked.delete(socket);
    const game = this.gameOf.get(socket);
    const playerId = game?.players.get(socket);
    if (!game || !playerId) return;
    this.gameOf.delete(socket);
    game.players.delete(socket);
    game.world.removePlayer(playerId);
    this.logger.log(`Player ${playerId} disconnected`);
    game.emptySince = performance.now();
    if (game.players.size === 0 && !game.password) this.games.delete(game.code);
    else this.broadcastOnline(game);
  }

  @SubscribeMessage('ping')
  handlePing(@MessageBody() body: unknown): ServerMessage | undefined {
    const ping = parsePing(body);
    return ping && { event: 'pong', data: ping };
  }

  @SubscribeMessage('input')
  handleInput(@ConnectedSocket() socket: WebSocket, @MessageBody() body: unknown): void {
    const game = this.gameOf.get(socket);
    const playerId = game?.players.get(socket);
    const input = parseInput(body);
    if (game && playerId && input) game.world.receive(playerId, input.steps);
  }

  private startGame(room: Room | undefined, password: string): Game {
    const map = room ? findMap(room.mapId)! : this.openMap;
    const game: Game = {
      code: room?.code,
      password,
      world: new World(map),
      players: new Map(),
      sentMatch: '',
      emptySince: 0,
    };
    this.games.set(game.code, game);
    return game;
  }

  private update(): void {
    const now = performance.now();
    const seconds = (now - this.lastUpdate) / 1000;
    this.lastUpdate = now;
    for (const game of this.games.values()) {
      if (game.players.size > 0) this.updateGame(game, seconds, now);
    }
  }

  private updateGame(game: Game, seconds: number, now: number): void {
    const { world, players } = game;
    world.advance(seconds);

    for (const [socket, playerId] of players) {
      const data = world.snapshotFor(playerId, now);
      if (data) this.send(socket, { event: 'snapshot', data });
    }

    const match = world.match();
    const text = JSON.stringify(match);
    if (text === game.sentMatch) return;
    game.sentMatch = text;
    for (const socket of players.keys()) this.send(socket, { event: 'match', data: match });
  }

  /** Without this, a phone that lost its connection would keep its place in a room for minutes. */
  private dropSilent(): void {
    for (const socket of this.gameOf.keys()) {
      if (!this.awake.delete(socket)) {
        socket.terminate();
        continue;
      }
      socket.ping();
    }
  }

  private forgetEmptyRooms(): void {
    const oldest = performance.now() - KEEP_PASSWORD_MS;
    for (const { code, players, emptySince } of this.games.values()) {
      if (players.size === 0 && emptySince < oldest) this.games.delete(code);
    }
  }

  private broadcastOnline({ players }: Game): void {
    for (const socket of players.keys()) {
      this.send(socket, { event: 'online', data: { count: players.size } });
    }
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }
}

function findOpenMap(): GameMap {
  const id = process.env.MAP ?? DEFAULT_MAP_ID;
  const map = findMap(id);
  if (!map) throw new Error(`There is no map called "${id}"`);
  return map;
}
