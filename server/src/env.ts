import type { GameRoom } from './game/game-room.js';
import type { Lobby } from './game/lobby.js';

/** The bindings in `wrangler.jsonc` in the root. */
export interface Env {
  /** One object for every room, named by its code. */
  ROOMS: DurableObjectNamespace<GameRoom>;
  /** Only the object named `LOBBY_NAME` is used. */
  LOBBY: DurableObjectNamespace<Lobby>;
  /** Opens the admin panel. A secret in Cloudflare, and in `.env` on a computer. */
  ADMIN_KEY?: string;
}

export const LOBBY_NAME = 'lobby';
