import {
  LOOKS,
  LOOK_NAMES,
  cleanName,
  readCharacter,
  readRoom,
  roomCode,
  roomQuery,
  type Character,
  type Mode,
  type Room,
} from '@snowbattle/shared';

const NAME_KEY = 'name';
const CHARACTER_KEY = 'character';
const KEY_KEY = 'key';

/** What this browser's player is called, or empty before they log in. */
export const playerName = cleanName(localStorage.getItem(NAME_KEY) ?? '');

/** Tells rooms which ones this browser made. Never shown to anyone. */
export const playerKey = localStorage.getItem(KEY_KEY) ?? newKey();

function newKey(): string {
  // Not randomUUID, which browsers only have on https and localhost.
  const key = crypto.getRandomValues(new Uint32Array(4)).join('-');
  localStorage.setItem(KEY_KEY, key);
  return key;
}

/** Loads the page again, which then uses the name. */
export function logIn(name: string): void {
  localStorage.setItem(NAME_KEY, name);
  window.location.reload();
}

/** How this browser's player wants to look. The first time it is a surprise. */
export function savedCharacter(): Character {
  let saved: Character | undefined;
  try {
    saved = readCharacter(JSON.parse(localStorage.getItem(CHARACTER_KEY) ?? 'null'));
  } catch {
    // Not JSON, so it is replaced below.
  }
  if (saved) return saved;
  const random = Object.fromEntries(
    LOOK_NAMES.map((look) => [look, Math.floor(Math.random() * LOOKS[look].length)]),
  ) as Character;
  saveCharacter(random);
  return random;
}

export function saveCharacter(character: Character): void {
  localStorage.setItem(CHARACTER_KEY, JSON.stringify(character));
}

/** The room this page was opened for, or undefined on the main page. Nobody joins without a name. */
export const room = playerName
  ? readRoom(new URLSearchParams(window.location.search))
  : undefined;

/** The address that brings a friend into `target`. */
export const roomLink = (target: Room) => `${window.location.origin}/?${roomQuery(target)}`;

/** The password entered in this tab. Reconnecting and reloading use it again. */
export const savedPassword = () => (room && sessionStorage.getItem(room.code)) ?? '';
export const forgetPassword = () => room && sessionStorage.removeItem(room.code);

/** Opens a new room on this map. The server starts it when the page connects. */
export function openNewRoom(mapId: string, mode: Mode, isPublic: boolean, password: string): void {
  const code = roomCode(crypto.getRandomValues(new Uint8Array(8)));
  openRoom({ code, mapId, mode, locked: password !== '', isPublic }, password);
}

/** Loads the page again for `target`, which then connects with the password. */
export function openRoom(target: Room, password: string): void {
  if (password) sessionStorage.setItem(target.code, password);
  // Assigning the address the page already has loads it again too.
  window.location.assign(roomLink(target));
}
