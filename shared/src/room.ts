import { findMap } from './maps/index.js';

/** All playing happens in rooms. Each is a game of its own for whoever has its link. */
export const ROOM = {
  /** One for every spawn. */
  maxPlayers: 8,
  /** They give up their places when more people come. */
  maxBots: 7,
  /** How good the bots are, worst first. What that means is in the server's `bot.ts`. */
  botLevels: ['easy', 'normal', 'hard'],
  /** Maps to choose from when making a room. A link can also name any other map. */
  mapIds: ['forest', 'house', 'castle', 'village'],
  maxPasswordLength: 32,
  /** In `gun` mode, hits upgrade a player's snowballs through `SNOWBALL_KINDS`. */
  modes: ['simple', 'gun'],
  /** Seconds that the manager can choose from to start a match by itself. */
  timers: [10, 30, 60],
} as const;

export type Mode = (typeof ROOM.modes)[number];
export type BotLevel = (typeof ROOM.botLevels)[number];

const CODE_LENGTH = 8;
/** 32 of them, so a random byte picks each one equally often. No l or o, which look like 1 and 0. */
const CODE_LETTERS = '0123456789abcdefghijkmnpqrstuvwx';
const CODE = new RegExp(`^[${CODE_LETTERS}]{${CODE_LENGTH}}$`);

/**
 * Everything there is to know about a room is in its link, so the link keeps
 * working after everyone has left and after the server restarts. Only a password
 * is not in it, so that friends have to enter it.
 */
export interface Room {
  code: string;
  /** Used by whoever comes first. Others get the map the room already plays. */
  mapId: string;
  /** Used by whoever comes first, like the map. */
  mode: Mode;
  /** True when players need a password. */
  locked: boolean;
  /** True when the main page lists it for everyone. Never together with `locked`. */
  isPublic: boolean;
}

/** A room as the main page lists it. */
export interface PublicRoom {
  code: string;
  mapId: string;
  mode: Mode;
  players: number;
}

/** Makes a room code from 8 random bytes. Knowing the code is what lets people in. */
export function roomCode(randomBytes: Uint8Array): string {
  return Array.from(randomBytes.subarray(0, CODE_LENGTH), (byte) => CODE_LETTERS[byte % 32]).join('');
}

/** The part of a link after the `?`. The page and the WebSocket use the same. */
export function roomQuery({ code, mapId, mode, locked, isPublic }: Room): string {
  const gun = mode === 'gun' ? '&mode=gun' : '';
  return `room=${code}&map=${mapId}${gun}${locked ? '&locked=1' : ''}${isPublic ? '&public=1' : ''}`;
}

/** Reads `roomQuery` back. Without a valid room it is undefined. */
export function readRoom(query: { get(name: string): string | null }): Room | undefined {
  const code = query.get('room');
  if (!code || !CODE.test(code)) return undefined;
  const mapId = findMap(query.get('map') ?? '')?.id ?? ROOM.mapIds[0];
  const locked = query.get('locked') !== null;
  const mode = query.get('mode') === 'gun' ? 'gun' : 'simple';
  return { code, mapId, mode, locked, isPublic: !locked && query.get('public') !== null };
}
