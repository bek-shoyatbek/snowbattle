import { readRoom, roomCode, roomQuery, type Room } from '@snowbattle/shared';

/** The room this page was opened for, or undefined on the page for making one. */
export const room = readRoom(new URLSearchParams(window.location.search));

/** The address that brings a friend into `target`. */
export const roomLink = (target: Room) => `${window.location.origin}/?${roomQuery(target)}`;

/** The password entered in this tab. Reconnecting and reloading use it again. */
export const savedPassword = () => (room && sessionStorage.getItem(room.code)) ?? '';
export const forgetPassword = () => room && sessionStorage.removeItem(room.code);

/** Opens a new room on this map. The server starts it when the page connects. */
export function openNewRoom(mapId: string, password: string): void {
  const code = roomCode(crypto.getRandomValues(new Uint8Array(8)));
  openRoom({ code, mapId, locked: password !== '' }, password);
}

/** Loads the page again for `target`, which then connects with the password. */
export function openRoom(target: Room, password: string): void {
  if (password) sessionStorage.setItem(target.code, password);
  // Assigning the address the page already has loads it again too.
  window.location.assign(roomLink(target));
}
