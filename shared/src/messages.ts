import type { Character } from './character.js';
import type { Vec3 } from './map.js';
import type { MoveInput, MoveState } from './movement.js';
import type { BotLevel, Mode, PublicRoom } from './room.js';
import type { Snowball } from './snowball.js';

/**
 * Every WebSocket message is JSON shaped like `{ "event": string, "data": object }`.
 * Add new messages here so the client and server always agree on them.
 */

/** Messages the client sends to the server. */
export interface ClientEvents {
  /**
   * Measures latency, and shows that the player is still there. It is always the same
   * text, so that Cloudflare can answer it without waking the room.
   */
  ping: Record<string, never>;
  /** Answers `locked`. Each connection gets one try. */
  join: { password: string };
  /** Sent after `welcome`. Until then, and without one, the player is called "Player 1" or so. */
  name: {
    name: string;
    /** A secret of this browser, by which the room knows its creator again. */
    key: string;
  };
  /** Sent after `welcome`, and when the player changes how they look. */
  character: { character: Character };
  /** Only from the manager, before a match. Starts it in this many seconds, or `null` stops the timer. */
  start: { seconds: number | null };
  /** Only from the manager, before a match. How many bots play, see `ROOM.maxBots`, and how good they are. */
  bots: { count: number; level: BotLevel };
  /** Only from the creator. Deletes the room. */
  close: Record<string, never>;
  /** Something to say to everyone in the room, see `CHAT`. */
  chat: { text: string };
  /** What the player did, one entry per movement step, oldest first. */
  input: { steps: InputStep[] };
}

/** Longest timer the server accepts. */
export const MAX_START_SECONDS = 60;
export const MAX_KEY_LENGTH = 64;

/** Most steps the server accepts in one `input` message. */
export const MAX_STEPS_PER_MESSAGE = 30;

export interface InputStep extends MoveInput {
  /** Goes up by one each step, so the server can say which steps it has used. */
  seq: number;
  /** Looking up is positive, in radians. */
  pitch: number;
  /** Throws as soon as the player can, for as long as it is held. */
  throwing: boolean;
  /** Starts making a full set of snowballs. This also happens when they run out. */
  reload: boolean;
}

/** Messages the server sends to the client. */
export interface ServerEvents {
  /** Sent once, when the player is in the room. Then comes `lobby` or, during a match, `start`. */
  welcome: { playerId: string; mapId: string; mode: Mode };
  /** Sent to everyone before a match, whenever any of it changes, and again after the match. */
  lobby: {
    /** Who can start the match. */
    managerId: string;
    /** Milliseconds until the match starts by itself, or `null` without a timer. */
    startsIn: number | null;
    botLevel: BotLevel;
    /** Everyone in the room, in the order they came, and then the bots. */
    players: RoomPlayer[];
  };
  /** The match starts, or the player joins a running one. `yaw` is where to look first. */
  start: { yaw: number };
  /** Public rooms, for the main page. Sent to connections without a room, at once and at every change. */
  rooms: { rooms: PublicRoom[] };
  /** Sent instead of `welcome` when the room needs a password, and again when that was `wrong`. */
  locked: { wrong: boolean };
  /** Sent instead of `welcome` when the room has no place left. The server then disconnects. */
  full: Record<string, never>;
  /** Tells the creator, and nobody else, that the room is theirs to delete. Sent after their `name`. */
  creator: Record<string, never>;
  /** The room was deleted. The server then disconnects. Also sent instead of `welcome` to whoever comes later. */
  closed: Record<string, never>;
  /** The admin removed this player from the room. The server then disconnects, also whenever they come back. */
  removed: Record<string, never>;
  /** Sent to everyone in the same game when one of them connects or disconnects. */
  online: { count: number };
  /** What a player said. The sender gets it too. `coat` is the colour they wear, from `LOOKS`. */
  chat: { playerId: string; name: string; coat: number; text: string };
  /** Answers a `ping`. */
  pong: Record<string, never>;
  /** Where everyone is, sent many times a second. */
  snapshot: {
    /** Server clock in milliseconds. */
    time: number;
    /** The last of the receiver's steps that is included in `self`. */
    lastSeq: number;
    self: MoveState;
    /** Which way the receiver faces when they come back after a knockout. */
    yaw: number;
    /** Snowballs the receiver has left to throw. */
    carried: number;
    reloading: boolean;
    /** Times the receiver was hit since they last came back. */
    hits: number;
    /** Hits that count towards better snowballs, see `levelFor`. Always 0 in simple mode. */
    upgradeHits: number;
    /** True while the receiver keeps losing hearts to fire. */
    burning: boolean;
    /** Players the receiver has knocked out in this match. */
    knockouts: number;
    /** Seconds until a knocked out receiver comes back, or 0 while they play. */
    backIn: number;
    /** Everyone else who is not knocked out. */
    others: OtherPlayer[];
    /** Snowballs in the air. */
    snowballs: (Snowball & { level: number })[];
    /** Where snowballs landed since the previous snapshot. */
    splats: Splat[];
  };
  /** Sent to everyone whenever any of it changes. */
  match: {
    /** Whole seconds until the match ends or, when it is over, until everyone is back in the lobby. */
    secondsLeft: number;
    over: boolean;
    /** Everyone in the game, best first. */
    scores: Score[];
  };
}

export interface RoomPlayer {
  id: string;
  name: string;
  /** True when the computer plays it. */
  bot: boolean;
  /** Nobody else in the room has the same coat, so it may not be the one they asked for. */
  character: Character;
}

/** Where a snowball landed, and which of `SNOWBALL_KINDS` it was. */
export interface Splat extends Vec3 {
  level: number;
}

export interface Score extends RoomPlayer {
  points: number;
  knockouts: number;
}

export interface OtherPlayer {
  id: string;
  position: Vec3;
  yaw: number;
  pitch: number;
  crouching: boolean;
  burning: boolean;
}

/** Union of `{ event, data }` for every event in the map. */
export type MessageOf<Events> = {
  [E in keyof Events]: { event: E; data: Events[E] };
}[keyof Events];

export type ClientMessage = MessageOf<ClientEvents>;
export type ServerMessage = MessageOf<ServerEvents>;
