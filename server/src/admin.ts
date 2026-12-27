import { ADMIN_PATH, type AdminOverview } from '@snowbattle/shared';
import { LOBBY_NAME, type Env } from './env.js';

/** A shorter key could be guessed, so it counts as missing. */
const MIN_KEY_LENGTH = 20;
const ROOM_PATH = new RegExp(`^${ADMIN_PATH}/rooms/(\\w+)(?:/players/([\\w-]+))?$`);

/** Answers the admin panel. Nothing here runs without the right key. */
export async function handleAdmin(request: Request, env: Env): Promise<Response> {
  if (!env.ADMIN_KEY || env.ADMIN_KEY.length < MIN_KEY_LENGTH) return new Response('No admin key', { status: 503 });
  if (!(await isSame(request.headers.get('Authorization') ?? '', `Bearer ${env.ADMIN_KEY}`))) {
    return new Response('Wrong key', { status: 401 });
  }

  const { pathname } = new URL(request.url);
  if (request.method === 'GET' && pathname === ADMIN_PATH) return Response.json(await overview(env));
  const [, code, playerId] = ROOM_PATH.exec(pathname) ?? [];
  if (request.method === 'DELETE' && code) {
    const room = env.ROOMS.getByName(code);
    await (playerId ? room.remove(playerId) : room.close());
    return new Response(null, { status: 204 });
  }
  return new Response('Not found', { status: 404 });
}

/** Rooms tell who is in them only here, so that names are not kept anywhere else. */
async function overview(env: Env): Promise<AdminOverview> {
  const { codes, days } = await env.LOBBY.getByName(LOBBY_NAME).overview();
  const rooms = await Promise.all(
    codes.map((code) =>
      env.ROOMS.getByName(code)
        .details()
        .catch((error: unknown) => console.error(`Room ${code} did not answer`, error)),
    ),
  );
  return { rooms: rooms.filter((room) => room !== undefined), days };
}

/** Takes equally long wherever the texts differ, so the time says nothing about the key. */
async function isSame(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([a, b].map((text) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
  return crypto.subtle.timingSafeEqual(hashA!, hashB!);
}
