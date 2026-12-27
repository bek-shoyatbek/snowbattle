import type { Mode } from './room.js';

/** Where the admin panel asks the server. Every request needs `Authorization: Bearer <ADMIN_KEY>`. */
export const ADMIN_PATH = '/api/admin';

/** `GET ADMIN_PATH` answers with this. */
export interface AdminOverview {
  rooms: AdminRoom[];
  /** Oldest first, without the days on which nobody came. */
  days: Day[];
}

/** An open room, also a private one. */
export interface AdminRoom {
  code: string;
  mapId: string;
  mode: Mode;
  isPublic: boolean;
  /** True when it has a password. */
  locked: boolean;
  /** False in the lobby. */
  playing: boolean;
  bots: number;
  players: { id: string; name: string }[];
}

/** What a room counts. These are sums, so they say nothing about single players. */
export interface Counts {
  /** Rooms that were made. */
  rooms: number;
  matches: number;
  /** Time in matches, added up over all players. */
  playedMs: number;
  /** Time in matches, added up over all rooms. That is when Cloudflare counts a room as awake. */
  awakeMs: number;
  /** Messages from players that reached a room. */
  messages: number;
}

export interface Day extends Counts {
  /** Such as `2026-12-27`. Days change at 00:00 UTC, like Cloudflare's limits. */
  day: string;
  /** Different browsers that joined a room. */
  players: number;
  /** Most players at the same time. */
  peak: number;
}

/**
 * What Cloudflare's free plan allows in a day. It counts 20 messages as one of 100,000
 * requests, and 0.125 GB-s of 13,000 for each second a room is awake.
 */
export const FREE_PER_DAY = {
  messages: 20 * 100_000,
  awakeMs: (13_000 / 0.125) * 1000,
} as const satisfies Partial<Counts>;
