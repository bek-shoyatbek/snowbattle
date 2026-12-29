import { DurableObject } from 'cloudflare:workers';
import {
  CHAT,
  ChatLimit,
  LOOKS,
  ROOM,
  findMap,
  readRoom,
  type AdminRoom,
  type BotLevel,
  type Character,
  type ClientMessage,
  type Counts,
  type Mode,
  type Room,
  type RoomPlayer,
  type ServerMessage,
} from '@snowbattle/shared';
import { LOBBY_NAME, type Env } from '../env.js';
import { botsFor } from './bots.js';
import { REPORT_EVERY_MS } from './lobby.js';
import { parseBots, parseCharacter, parseChat, parseInput, parseJoin, parseName, parseStart } from './parse-message.js';
import { World } from './world.js';

const UPDATES_PER_SECOND = 30;
/**
 * Whoever is silent for this long is gone, such as a phone that went to sleep. Clients send
 * something every 2 seconds during a match and every 15 in the lobby. There, browsers may
 * slow that down to once a minute while the player looks at another tab.
 */
const SILENT_MS = { match: 20_000, lobby: 75_000 };
const CHECK_EVERY_MS = { match: 10_000, lobby: 30_000 };
/**
 * How long an empty room remembers its password and its creator. After this, the first player to
 * return sets them again. A deleted room stays closed for as long.
 */
const KEEP_ROOM_MS = 24 * 60 * 60 * 1000;
/** Shorter than in the browser, because messages can arrive closer together than they were sent. */
const CHAT_BURST_MS = CHAT.burstMs - 1000;

/** What a room keeps in storage, so that it survives sleep and restarts. Decided by the first player and their link. */
interface Kept {
  /** Empty when anyone with the link can join. */
  password: string;
  mapId: string;
  mode: Mode;
  isPublic: boolean;
  /** How many bots the manager wants. Fewer play while there is no place for them. */
  bots?: number;
  botLevel?: BotLevel;
  /** The creator's `key`. They are the manager whenever they are here. */
  creator?: string;
  /** The `key` of everyone the admin removed. They can't come back. */
  removed?: string[];
  /** When the manager's timer starts the match. */
  startsAt?: number;
  /** When to forget all this. Only set while nobody is here. */
  forgetAt?: number;
}

/** Kept with the socket, because the room forgets everything else when it sleeps. */
interface Player extends Omit<RoomPlayer, 'bot'> {
  /** The lowest from 1 that nobody else has. It is only for calling them "Player 2". */
  number: number;
  /** Missing until the player has sent their name. */
  key?: string;
  joinedAt: number;
}
type Attached = { player: Player } | { asked: Room };

/**
 * One room. Cloudflare runs one of these for each room code, near the first player. Before and
 * after a match it only waits for messages, so that Cloudflare can put it to sleep, which costs nothing.
 */
export class GameRoom extends DurableObject<Env> {
  private kept?: Kept;
  /** True once the room is deleted. Without this, the next one to open the link would bring it back. */
  private closed: boolean;
  /** The running match. In the lobby there is none. */
  private world?: World;
  /** In the order they came. */
  private readonly players = new Map<WebSocket, Player>();
  /** Who still has to send the password, and with which link they came. */
  private readonly asked = new Map<WebSocket, Room>();
  /** When each player last sent something other than a ping. */
  private readonly heard = new Map<WebSocket, number>();
  private readonly chatLimits = new Map<WebSocket, ChatLimit>();
  /** The scores as last sent, because only changes are sent. */
  private sentMatch = '';
  /** Only runs during a match, because it keeps the room awake. */
  private timer?: ReturnType<typeof setInterval>;
  private lastUpdate = 0;
  private lastReport = 0;
  /** Since the last report. */
  private counts = noCounts();
  /** Always the same one, because only calls through one stub arrive in order. */
  private lobby = this.env.LOBBY.getByName(LOBBY_NAME);

  /** Runs for a new room, and again each time it wakes up. */
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.kept = ctx.storage.kv.get<Kept>('kept');
    this.closed = ctx.storage.kv.get<boolean>('closed') ?? false;
    const players: [WebSocket, Player][] = [];
    for (const socket of this.closed ? [] : ctx.getWebSockets()) {
      const attached = socket.deserializeAttachment() as Attached;
      if ('player' in attached) players.push([socket, attached.player]);
      else this.asked.set(socket, attached.asked);
    }
    players.sort(([, a], [, b]) => a.joinedAt - b.joinedAt || a.number - b.number);
    for (const [socket, player] of players) this.players.set(socket, player);
    const [ping, pong] = ['ping', 'pong'].map((event) => JSON.stringify({ event, data: {} }));
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(ping!, pong!));
  }

  override fetch(request: Request): Response {
    const room = readRoom(new URL(request.url).searchParams);
    if (!room) return new Response('Not found', { status: 404 });
    const { 0: client, 1: socket } = new WebSocketPair();
    if (this.closed || this.isFull()) {
      // Not with acceptWebSocket, because then a close this early never reaches the player.
      socket.accept();
      turnAway(socket, this.closed ? 'closed' : 'full');
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(socket);
    if (room.locked || this.kept?.password) {
      this.asked.set(socket, room);
      attach(socket, { asked: room });
      send(socket, { event: 'locked', data: { wrong: false } });
    } else {
      this.enter(socket, room, '');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): void {
    const message = readMessage(raw);
    const player = this.players.get(socket);
    if (player) this.heard.set(socket, Date.now());
    this.counts.messages++;
    switch (message?.event) {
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
        if (player && named) this.rename(socket, player, named);
        break;
      }
      case 'start': {
        const start = parseStart(message.data);
        if (start && !this.world && player && player === this.manager()) this.startIn(start.seconds);
        break;
      }
      case 'bots': {
        const bots = parseBots(message.data);
        if (!bots || this.world || !player || player !== this.manager()) break;
        this.keep({ ...this.kept!, bots: bots.count, botLevel: bots.level ?? this.botLevel() });
        this.broadcastLobby();
        break;
      }
      case 'close':
        if (player && this.isCreator(player)) this.close();
        break;
      case 'character': {
        const dressed = parseCharacter(message.data);
        if (player && dressed) this.dress(socket, player, dressed.character);
        break;
      }
      case 'chat': {
        const chat = parseChat(message.data);
        if (player && chat) this.say(socket, player, chat.text);
        break;
      }
      case 'input': {
        const input = parseInput(message.data);
        if (player && input) this.world?.receive(player.id, input.steps);
        break;
      }
    }
  }

  override webSocketClose(socket: WebSocket): void {
    this.leave(socket);
    // Without this, the player's side keeps waiting for the connection to end.
    socket.close();
  }

  override webSocketError(socket: WebSocket): void {
    this.leave(socket);
  }

  /** Forgets a room that stayed empty. In one with players it starts the match in time, and drops who is gone. */
  override async alarm(): Promise<void> {
    if (this.players.size === 0) {
      // Without a time, a restart cut everyone off, and they are about to come back.
      if (this.kept && Date.now() < (this.kept.forgetAt ?? Infinity)) return this.waitEmpty();
      this.kept = undefined;
      this.closed = false;
      await this.ctx.storage.deleteAll();
      return;
    }
    const { startsAt } = this.kept!;
    if (!this.world && startsAt !== undefined && Date.now() >= startsAt) this.startMatch();
    this.dropSilent();
    if (this.players.size === 0) return;
    if (Date.now() - this.lastReport >= REPORT_EVERY_MS) this.report();
    this.setAlarm();
  }

  /** Deletes the room and sends everyone away. Whoever calls this checks first that they may. */
  close(): void {
    const sockets = [...this.players.keys(), ...this.asked.keys()];
    this.players.clear();
    this.asked.clear();
    this.heard.clear();
    this.chatLimits.clear();
    this.endMatch();
    if (this.kept) this.report();
    this.kept = undefined;
    this.closed = true;
    this.ctx.storage.kv.delete('kept');
    this.ctx.storage.kv.put('closed', true);
    void this.ctx.storage.setAlarm(Date.now() + KEEP_ROOM_MS);
    for (const socket of sockets) turnAway(socket, 'closed');
  }

  /** For the admin panel. */
  details(): AdminRoom | undefined {
    if (!this.kept || this.players.size === 0) return undefined;
    const { mapId, mode, isPublic, password } = this.kept;
    return {
      code: this.ctx.id.name!,
      mapId,
      mode,
      isPublic,
      locked: password !== '',
      playing: this.world !== undefined,
      bots: this.bots().length,
      players: [...this.players.values()].map(({ id, name }) => ({ id, name })),
    };
  }

  /** Throws a player out for as long as the room is remembered. Like `close`, it doesn't check who asks. */
  remove(playerId: string): void {
    for (const [socket, { id, key }] of [...this.players]) {
      if (id !== playerId) continue;
      if (key !== undefined) this.keep({ ...this.kept!, removed: [...new Set(this.kept!.removed).add(key)] });
      this.leave(socket);
      turnAway(socket, 'removed');
    }
  }

  private enter(socket: WebSocket, { mapId, mode, isPublic }: Room, password: string): void {
    if (!this.kept) {
      this.keep({ password, mapId, mode, isPublic });
      this.counts.rooms++;
    }
    const kept = this.kept!;
    if (kept.password !== password) {
      send(socket, { event: 'locked', data: { wrong: true } });
      return;
    }
    // It can fill up while someone types the password.
    if (this.isFull()) {
      turnAway(socket, 'full');
      return;
    }

    const number = this.freeNumber();
    const player: Player = {
      id: crypto.randomUUID(),
      number,
      name: `Player ${number}`,
      character: { coat: this.freeCoat(number - 1), hatColor: 0, hat: 0, skin: 0 },
      joinedAt: Date.now(),
    };
    this.players.set(socket, player);
    attach(socket, { player });
    if (this.players.size === 1) {
      this.keep({ ...kept, forgetAt: undefined });
      this.setAlarm();
    }

    send(socket, { event: 'welcome', data: { playerId: player.id, mapId: kept.mapId, mode: kept.mode } });
    this.broadcastOnline();
    if (this.world) {
      this.updateBots(this.world);
      this.join(this.world, socket, player);
    } else {
      this.broadcastLobby();
    }
    this.report();
  }

  private leave(socket: WebSocket): void {
    this.asked.delete(socket);
    const player = this.players.get(socket);
    if (!player) return;
    this.players.delete(socket);
    this.heard.delete(socket);
    this.chatLimits.delete(socket);
    this.world?.removePlayer(player.id);
    this.report();
    if (this.players.size === 0) {
      this.endMatch();
      this.waitEmpty();
      return;
    }
    this.broadcastOnline();
    if (this.world) this.updateBots(this.world);
    else this.broadcastLobby();
  }

  private waitEmpty(): void {
    const forgetAt = Date.now() + KEEP_ROOM_MS;
    this.keep({ ...this.kept!, startsAt: undefined, forgetAt });
    void this.ctx.storage.setAlarm(forgetAt);
  }

  private rename(socket: WebSocket, player: Player, { name, key }: { name: string; key: string }): void {
    const isNew = player.key === undefined;
    Object.assign(player, { name, key });
    attach(socket, { player });
    if (this.kept!.removed?.includes(key)) {
      this.remove(player.id);
      return;
    }
    if (isNew) this.report(key);
    const [first] = this.players.values();
    if (!this.kept!.creator && player === first) this.keep({ ...this.kept!, creator: key });
    if (this.isCreator(player)) send(socket, { event: 'creator', data: {} });
    this.world?.rename(player.id, name);
    if (!this.world) this.broadcastLobby();
  }

  /** Passes a message on and forgets it. Nobody talks before `rename` knows that the admin didn't remove them. */
  private say(socket: WebSocket, { id, key, name, character }: Player, text: string): void {
    if (key === undefined) return;
    const limit = this.chatLimits.get(socket) ?? new ChatLimit(CHAT_BURST_MS);
    this.chatLimits.set(socket, limit);
    if (!limit.allow(Date.now())) return;
    this.broadcast({ event: 'chat', data: { playerId: id, name, coat: character.coat, text } });
  }

  /** When someone else wears the coat, the player gets another one. */
  private dress(socket: WebSocket, player: Player, character: Character): void {
    player.character = { ...character, coat: this.freeCoat(character.coat, player) };
    attach(socket, { player });
    if (this.world) {
      this.world.dress(player.id, player.character);
      this.updateBots(this.world);
    } else {
      this.broadcastLobby();
    }
  }

  /**
   * The creator, or while they are away whoever is here longest. After a dropped connection the
   * creator can be here twice for a while, and the newest is the real one.
   */
  private manager(): Player {
    const players = [...this.players.values()];
    return players.findLast((player) => this.isCreator(player)) ?? players[0]!;
  }

  private isCreator({ key }: Player): boolean {
    return key !== undefined && key === this.kept!.creator;
  }

  private startIn(seconds: number | null): void {
    if (seconds === 0) {
      this.startMatch();
    } else {
      this.keep({ ...this.kept!, startsAt: seconds === null ? undefined : Date.now() + seconds * 1000 });
      this.broadcastLobby();
    }
    this.setAlarm();
  }

  private startMatch(): void {
    const { mapId, mode } = this.kept!;
    this.keep({ ...this.kept!, startsAt: undefined });
    this.world = new World(findMap(mapId)!, mode);
    this.counts.matches++;
    for (const [socket, player] of this.players) this.join(this.world, socket, player);
    this.updateBots(this.world);
    this.sentMatch = '';
    this.lastUpdate = performance.now();
    this.timer = setInterval(() => this.update(), 1000 / UPDATES_PER_SECOND);
  }

  private join(world: World, socket: WebSocket, { id, name, character }: Player): void {
    send(socket, { event: 'start', data: world.addPlayer(id, name, character) });
  }

  private bots(): RoomPlayer[] {
    const people = [...this.players.values()].map(({ character }) => character);
    return botsFor(this.kept!.bots ?? 0, people);
  }

  private botLevel(): BotLevel {
    return this.kept!.botLevel ?? 'normal';
  }

  /** Bots go when people need their places or coats, and come back when people leave. */
  private updateBots(world: World): void {
    const bots = this.bots();
    world.keepBots(bots.map(({ id }) => id));
    for (const { id, name, character } of bots) {
      if (world.has(id)) world.dress(id, character);
      else world.addBot(id, name, character, this.botLevel());
    }
  }

  private endMatch(): void {
    clearInterval(this.timer);
    this.world = undefined;
  }

  private update(): void {
    const world = this.world!;
    const now = performance.now();
    const passed = now - this.lastUpdate;
    world.advance(passed / 1000);
    this.lastUpdate = now;
    this.counts.awakeMs += passed;
    this.counts.playedMs += passed * this.players.size;
    if (world.ended) {
      this.endMatch();
      // Now, because the counts are lost when the room goes to sleep.
      this.report();
      this.broadcastLobby();
      return;
    }

    for (const [socket, { id }] of this.players) {
      const data = world.snapshotFor(id, now);
      if (data) send(socket, { event: 'snapshot', data });
    }

    const match = world.match();
    const text = JSON.stringify(match);
    if (text === this.sentMatch) return;
    this.sentMatch = text;
    this.broadcast({ event: 'match', data: match });
  }

  /** Without this, a phone that lost its connection would keep its place in the room for minutes. */
  private dropSilent(): void {
    const oldest = Date.now() - SILENT_MS[this.world ? 'match' : 'lobby'];
    for (const [socket, { joinedAt }] of [...this.players]) {
      const pingedAt = this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0;
      if (Math.max(pingedAt, this.heard.get(socket) ?? 0, joinedAt) >= oldest) continue;
      this.leave(socket);
      socket.close();
    }
  }

  /** There is only one alarm, so this sets it for whatever is next. */
  private setAlarm(): void {
    const check = Date.now() + CHECK_EVERY_MS[this.world ? 'match' : 'lobby'];
    void this.ctx.storage.setAlarm(Math.min(check, this.kept!.startsAt ?? Infinity));
  }

  private keep(kept: Kept): void {
    this.kept = kept;
    this.ctx.storage.kv.put('kept', kept);
  }

  private isFull(): boolean {
    return this.players.size >= ROOM.maxPlayers;
  }

  /** The lowest player number that nobody has. */
  private freeNumber(): number {
    const taken = new Set([...this.players.values()].map(({ number }) => number));
    let number = 1;
    while (taken.has(number)) number++;
    return number;
  }

  /** The coat `wish`, or the next one that nobody but `player` wears. */
  private freeCoat(wish: number, player?: Player): number {
    const others = [...this.players.values()].filter((other) => other !== player);
    const taken = new Set(others.map(({ character }) => character.coat));
    const coats = LOOKS.coat.map((_, i) => (wish + i) % LOOKS.coat.length);
    return coats.find((coat) => !taken.has(coat)) ?? wish;
  }

  /** Tells the main page about a public room, and the admin panel about any. `key` is from a player who just came. */
  private report(key?: string): void {
    const { isPublic, mapId, mode } = this.kept!;
    this.lastReport = Date.now();
    const { counts } = this;
    this.counts = noCounts();
    const code = this.ctx.id.name!;
    this.ctx.waitUntil(
      this.lobby.report({ code, mapId, mode, isPublic, players: this.players.size }, counts, key).catch((error: unknown) => {
        // The game goes on, and the next report needs a new stub.
        console.error('The lobby did not answer', error);
        this.lobby = this.env.LOBBY.getByName(LOBBY_NAME);
      }),
    );
  }

  private broadcastOnline(): void {
    this.broadcast({ event: 'online', data: { count: this.players.size } });
  }

  private broadcastLobby(): void {
    const { startsAt } = this.kept!;
    this.broadcast({
      event: 'lobby',
      data: {
        managerId: this.manager().id,
        startsIn: startsAt === undefined ? null : Math.max(0, startsAt - Date.now()),
        botLevel: this.botLevel(),
        players: [
          ...[...this.players.values()].map(({ id, name, character }) => ({ id, name, bot: false, character })),
          ...this.bots(),
        ],
      },
    });
  }

  private broadcast(message: ServerMessage): void {
    for (const socket of this.players.keys()) send(socket, message);
  }
}

function noCounts(): Counts {
  return { rooms: 0, matches: 0, playedMs: 0, awakeMs: 0, messages: 0 };
}

function attach(socket: WebSocket, attached: Attached): void {
  socket.serializeAttachment(attached);
}

function turnAway(socket: WebSocket, event: 'full' | 'closed' | 'removed'): void {
  send(socket, { event, data: {} });
  socket.close();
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
