import { DurableObject } from 'cloudflare:workers';
import { ROOM, type Counts, type Day, type PublicRoom, type ServerMessage } from '@snowbattle/shared';
import type { Env } from '../env.js';

/** Most public rooms the main page gets, so that the list stays small. */
const MAX_LISTED = 50;
/** Running rooms report at least this often. */
export const REPORT_EVERY_MS = 60_000;
/**
 * A room that stopped without saying so, such as in a deploy, is listed until then.
 * shortcut: nothing removes it from pages that are already open until another room changes.
 */
const FORGET_AFTER_MS = 2.5 * REPORT_EVERY_MS;

/** Only public rooms are shown on the main page. Private ones are for the admin panel. */
type OpenRoom = PublicRoom & { isPublic: boolean };
type Listed = OpenRoom & { reportedAt: number };

/** Days that the admin panel gets. */
const MAX_DAYS = 30;

/**
 * Tells everyone on the main page which public rooms are open, and keeps the daily numbers
 * for the admin panel. It sleeps between changes, which costs nothing, so the list is in storage and Cloudflare keeps the sockets.
 */
export class Lobby extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS days (
        day TEXT PRIMARY KEY, players INTEGER, peak INTEGER, rooms INTEGER, matches INTEGER,
        playedMs INTEGER, awakeMs INTEGER, messages INTEGER
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS seen (day TEXT, who TEXT, PRIMARY KEY (day, who)) WITHOUT ROWID;
    `);
  }

  override fetch(): Response {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.send(this.message(this.rooms()));
    return new Response(null, { status: 101, webSocket: client });
  }

  /** The main page has nothing to say, but Cloudflare expects a handler. */
  override webSocketMessage(): void {}

  /**
   * Called by rooms at every change, with what they counted since the last time. One without
   * players is taken off the list. `key` is from a player who just came.
   */
  async report(room: OpenRoom, counts: Counts, key?: string): Promise<void> {
    this.list(room);
    this.count(counts);
    if (key !== undefined) await this.countPlayer(key);
  }

  /** For the admin panel. */
  overview(): { codes: string[]; days: Day[] } {
    const days = this.ctx.storage.sql.exec(`SELECT * FROM days ORDER BY day DESC LIMIT ${MAX_DAYS}`);
    return { codes: this.rooms().map(({ code }) => code), days: (days.toArray() as unknown as Day[]).reverse() };
  }

  private list(room: OpenRoom): void {
    const before = this.rooms();
    const after = before.filter(({ code }) => code !== room.code);
    if (room.players > 0) after.push({ ...room, reportedAt: Date.now() });
    this.ctx.storage.kv.put('rooms', after);
    const message = this.message(after);
    if (message === this.message(before)) return;
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState === WebSocket.OPEN) socket.send(message);
    }
  }

  private count({ rooms, matches, playedMs, awakeMs, messages }: Counts): void {
    const online = this.rooms().reduce((sum, { players }) => sum + players, 0);
    this.ctx.storage.sql.exec(
      `INSERT INTO days (day, players, peak, rooms, matches, playedMs, awakeMs, messages) VALUES (?, 0, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (day) DO UPDATE SET peak = max(peak, excluded.peak), rooms = rooms + excluded.rooms,
         matches = matches + excluded.matches, playedMs = playedMs + excluded.playedMs,
         awakeMs = awakeMs + excluded.awakeMs, messages = messages + excluded.messages`,
      ...[today(), online, rooms, matches, Math.round(playedMs), Math.round(awakeMs), messages],
    );
  }

  /**
   * Counts a browser once a day. It keeps only a hash that differs every day, until someone
   * comes on a later day, so it can't tell who came back.
   */
  private async countPlayer(key: string): Promise<void> {
    const day = today();
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${day} ${key}`));
    const who = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const { sql } = this.ctx.storage;
    sql.exec('DELETE FROM seen WHERE day < ?', day);
    const added = sql.exec('INSERT OR IGNORE INTO seen VALUES (?, ?) RETURNING 1', day, who).toArray();
    if (added.length > 0) sql.exec('UPDATE days SET players = players + 1 WHERE day = ?', day);
  }

  private rooms(): Listed[] {
    const oldest = Date.now() - FORGET_AFTER_MS;
    const rooms = this.ctx.storage.kv.get<Listed[]>('rooms') ?? [];
    return rooms.filter(({ reportedAt }) => reportedAt > oldest);
  }

  /** The fullest rooms first, and those without a place last. */
  private message(listed: Listed[]): string {
    const rooms = listed
      .filter(({ isPublic }) => isPublic)
      .map(({ code, mapId, mode, players }) => ({ code, mapId, mode, players }))
      .sort((a, b) => (b.players % ROOM.maxPlayers) - (a.players % ROOM.maxPlayers))
      .slice(0, MAX_LISTED);
    return JSON.stringify({ event: 'rooms', data: { rooms } } satisfies ServerMessage);
  }
}

/** In UTC, because the daily limits start again then. */
function today(): string {
  return new Date().toISOString().slice(0, 10);
}
