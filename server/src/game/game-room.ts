import { DurableObject } from 'cloudflare:workers';
import {
  ROOM,
  findMap,
  readRoom,
  type ClientMessage,
  type Mode,
  type Room,
  type ServerMessage,
} from '@snowbattle/shared';
import { LOBBY_NAME, type Env } from '../env.js';
import { REPORT_EVERY_MS } from './lobby.js';
import { parseCharacter, parseInput, parseJoin, parseName, parsePing } from './parse-message.js';
import { World } from './world.js';

const UPDATES_PER_SECOND = 30;
/** Clients send something every two seconds. One this silent is gone, such as a phone that went to sleep. */
const SILENT_MS = 20_000;
const CHECK_EVERY_MS = 10_000;
/** How long an empty room keeps its password. After this, the first player to return sets it again. */
const KEEP_PASSWORD_MS = 24 * 60 * 60 * 1000;

/** What a room with a password keeps in storage, so that it survives a restart. */
interface Kept {
  password: string;
  mapId: string;
  mode: Mode;
}

/** The running game of the room. It exists while someone is in it, or longer with a password. */
interface Game {
  /** Set by the first player, or empty when anyone with the link can join. */
  password: string;
  /** Decided by the first player's link. */
  isPublic: boolean;
  world: World;
}

/** One room. Cloudflare runs one of these for each room code, near the first player. */
export class GameRoom extends DurableObject<Env> {
  private game?: Game;
  private readonly players = new Map<WebSocket, string>();
  /** Who still has to send the password, and with which link they came. */
  private readonly asked = new Map<WebSocket, Room>();
  /** When each player last sent something. */
  private readonly heard = new Map<WebSocket, number>();
  /** The match as last sent, because only changes are sent. */
  private sentMatch = '';
  /** Both only run while someone plays, because Cloudflare counts the time a room is awake. */
  private timer?: ReturnType<typeof setInterval>;
  private checkTimer?: ReturnType<typeof setInterval>;
  private lastUpdate = 0;
  private lastReport = 0;
  /** Always the same one, because only calls through one stub arrive in order. */
  private lobby = this.env.LOBBY.getByName(LOBBY_NAME);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const kept = ctx.storage.kv.get<Kept>('kept');
    if (kept) this.game = newGame(kept, false);
  }

  override fetch(request: Request): Response {
    const room = readRoom(new URL(request.url).searchParams);
    if (!room) return new Response('Not found', { status: 404 });
    const { 0: client, 1: socket } = new WebSocketPair();
    socket.accept();
    socket.addEventListener('message', ({ data }) => this.receive(socket, data));
    socket.addEventListener('close', () => this.leave(socket));
    socket.addEventListener('error', () => this.leave(socket));
    if (room.locked || this.game?.password) {
      this.asked.set(socket, room);
      send(socket, { event: 'locked', data: { wrong: false } });
    } else {
      this.enter(socket, room, '');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Forgets the password of a room that stayed empty. */
  override async alarm(): Promise<void> {
    if (this.players.size > 0) return;
    this.game = undefined;
    await this.ctx.storage.deleteAll();
  }

  private receive(socket: WebSocket, raw: unknown): void {
    if (this.players.has(socket)) this.heard.set(socket, performance.now());
    const message = readMessage(raw);
    const playerId = this.players.get(socket);
    switch (message?.event) {
      case 'ping': {
        const ping = parsePing(message.data);
        if (ping) send(socket, { event: 'pong', data: ping });
        break;
      }
      case 'join': {
        const room = this.asked.get(socket);
        const join = parseJoin(message.data);
        if (!room || !join) break;
        this.asked.delete(socket);
        this.enter(socket, room, join.password);
        break;
      }
      case 'name': {
        const named = parseName(message.data);
        if (playerId && named) this.game?.world.rename(playerId, named.name);
        break;
      }
      case 'character': {
        const dressed = parseCharacter(message.data);
        if (playerId && dressed) this.game?.world.dress(playerId, dressed.character);
        break;
      }
      case 'input': {
        const input = parseInput(message.data);
        if (playerId && input) this.game?.world.receive(playerId, input.steps);
        break;
      }
    }
  }

  private enter(socket: WebSocket, room: Room, password: string): void {
    const game = (this.game ??= newGame({ ...room, password }, room.isPublic));
    if (game.password !== password) {
      send(socket, { event: 'locked', data: { wrong: true } });
      return;
    }
    if (this.players.size >= ROOM.maxPlayers) {
      send(socket, { event: 'full', data: {} });
      socket.close();
      return;
    }

    const { world } = game;
    if (this.players.size === 0) this.start(game);
    const playerId = crypto.randomUUID();
    this.players.set(socket, playerId);
    this.heard.set(socket, performance.now());
    const { yaw } = world.addPlayer(playerId);

    send(socket, { event: 'welcome', data: { playerId, mapId: world.map.id, mode: world.mode, yaw } });
    this.broadcastOnline();
    this.report();
  }

  private leave(socket: WebSocket): void {
    this.asked.delete(socket);
    const playerId = this.players.get(socket);
    if (!playerId) return;
    this.players.delete(socket);
    this.heard.delete(socket);
    this.game?.world.removePlayer(playerId);
    this.broadcastOnline();
    this.report();
    if (this.players.size === 0) this.stop();
  }

  /** Someone came into the empty room. */
  private start({ password, world }: Game): void {
    this.lastUpdate = performance.now();
    this.timer = setInterval(() => this.update(), 1000 / UPDATES_PER_SECOND);
    this.checkTimer = setInterval(() => this.check(), CHECK_EVERY_MS);
    if (!password) return;
    this.ctx.storage.kv.put<Kept>('kept', { password, mapId: world.map.id, mode: world.mode });
    void this.ctx.storage.deleteAlarm();
  }

  /** The last player left. */
  private stop(): void {
    clearInterval(this.timer);
    clearInterval(this.checkTimer);
    if (this.game?.password) void this.ctx.storage.setAlarm(Date.now() + KEEP_PASSWORD_MS);
    else this.game = undefined;
  }

  private update(): void {
    const { world } = this.game!;
    const now = performance.now();
    world.advance((now - this.lastUpdate) / 1000);
    this.lastUpdate = now;

    for (const [socket, playerId] of this.players) {
      const data = world.snapshotFor(playerId, now);
      if (data) send(socket, { event: 'snapshot', data });
    }

    const match = world.match();
    const text = JSON.stringify(match);
    if (text === this.sentMatch) return;
    this.sentMatch = text;
    for (const socket of this.players.keys()) send(socket, { event: 'match', data: match });
  }

  /** Without this, a phone that lost its connection would keep its place in the room for minutes. */
  private check(): void {
    const now = performance.now();
    for (const [socket, heardAt] of this.heard) {
      if (now - heardAt < SILENT_MS) continue;
      this.leave(socket);
      socket.close();
    }
    if (this.players.size > 0 && now - this.lastReport >= REPORT_EVERY_MS) this.report();
  }

  /** Tells the main page about a public room. */
  private report(): void {
    if (!this.game?.isPublic) return;
    this.lastReport = performance.now();
    const { map, mode } = this.game.world;
    const code = this.ctx.id.name!;
    this.ctx.waitUntil(
      this.lobby
        .report({ code, mapId: map.id, mode, players: this.players.size })
        .catch((error: unknown) => {
          // The game goes on, and the next report needs a new stub.
          console.error('The lobby did not answer', error);
          this.lobby = this.env.LOBBY.getByName(LOBBY_NAME);
        }),
    );
  }

  private broadcastOnline(): void {
    for (const socket of this.players.keys()) {
      send(socket, { event: 'online', data: { count: this.players.size } });
    }
  }
}

function newGame({ password, mapId, mode }: Kept, isPublic: boolean): Game {
  return { password, isPublic, world: new World(findMap(mapId)!, mode) };
}

function readMessage(raw: unknown): { event?: ClientMessage['event']; data?: unknown } | undefined {
  if (typeof raw !== 'string') return undefined;
  try {
    return (JSON.parse(raw) as { event?: ClientMessage['event'] } | null) ?? undefined;
  } catch {
    return undefined;
  }
}

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}
