import { DurableObject } from 'cloudflare:workers';
import { ROOM, type PublicRoom, type ServerMessage } from '@snowbattle/shared';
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

type Listed = PublicRoom & { reportedAt: number };

/**
 * Tells everyone on the main page which public rooms are open. It sleeps between
 * changes, which costs nothing, so the list is in storage and Cloudflare keeps the sockets.
 */
export class Lobby extends DurableObject<Env> {
  override fetch(): Response {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.send(this.message(this.rooms()));
    return new Response(null, { status: 101, webSocket: client });
  }

  /** The main page has nothing to say, but Cloudflare expects a handler. */
  override webSocketMessage(): void {}

  /** Called by public rooms at every change. One without players is taken off the list. */
  report(room: PublicRoom): void {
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

  private rooms(): Listed[] {
    const oldest = Date.now() - FORGET_AFTER_MS;
    const rooms = this.ctx.storage.kv.get<Listed[]>('rooms') ?? [];
    return rooms.filter(({ reportedAt }) => reportedAt > oldest);
  }

  /** The fullest rooms first, and those without a place last. */
  private message(listed: Listed[]): string {
    const rooms = listed
      .map(({ code, mapId, mode, players }) => ({ code, mapId, mode, players }))
      .sort((a, b) => (b.players % ROOM.maxPlayers) - (a.players % ROOM.maxPlayers))
      .slice(0, MAX_LISTED);
    return JSON.stringify({ event: 'rooms', data: { rooms } } satisfies ServerMessage);
  }
}
