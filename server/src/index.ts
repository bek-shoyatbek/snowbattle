import { ADMIN_PATH, WS_PATH, readRoom } from '@snowbattle/shared';
import { handleAdmin } from './admin.js';
import { LOBBY_NAME, type Env } from './env.js';

export { GameRoom } from './game/game-room.js';
export { Lobby } from './game/lobby.js';

/** Brings each WebSocket to its room, or without one to the lobby. Cloudflare serves the built client itself. */
export default {
  fetch(request, env) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === ADMIN_PATH || pathname.startsWith(`${ADMIN_PATH}/`)) return handleAdmin(request, env);
    if (pathname !== WS_PATH) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 });
    }
    const room = readRoom(searchParams);
    return (room ? env.ROOMS.getByName(room.code) : env.LOBBY.getByName(LOBBY_NAME)).fetch(request);
  },
} satisfies ExportedHandler<Env>;
