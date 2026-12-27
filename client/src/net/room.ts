import { readRoom, roomCode, roomQuery, type Room } from '@snowbattle/shared';

/** The room this page was opened for, or undefined in the open game. */
export const room = readRoom(new URLSearchParams(window.location.search));

/** The address that brings a friend into `target`. */
export const roomLink = (target: Room) => `${window.location.origin}/?${roomQuery(target)}`;

/** Opens a new room on this map. The server starts it when the page connects. */
export function openNewRoom(mapId: string): void {
  const code = roomCode(crypto.getRandomValues(new Uint8Array(8)));
  window.location.assign(roomLink({ code, mapId }));
}
