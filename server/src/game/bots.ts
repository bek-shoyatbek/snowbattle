import { LOOKS, ROOM, type Character, type RoomPlayer } from '@snowbattle/shared';

const NAMES = ['Flake', 'Yeti', 'Icicle', 'Frosty', 'Blizzard', 'Slush', 'Penguin'];

/**
 * The bots of a room that wants `wanted` of them, as far as `people` leave places. It gives the
 * same ones every time, so a room that slept doesn't have to remember them. Nobody wears the same
 * coat: people choose first, and only a bot whose own coat is taken gets another one.
 */
export function botsFor(wanted: number, people: readonly Character[]): RoomPlayer[] {
  const count = Math.min(wanted, ROOM.maxPlayers - people.length);
  const worn = new Set(people.map(({ coat }) => coat));
  const own = Array.from({ length: Math.max(0, count) }, (_, i) => LOOKS.coat.length - 1 - i);
  const free = LOOKS.coat.map((_, i) => i).filter((coat) => !worn.has(coat) && !own.includes(coat));
  return own.map((coat, i) => ({
    id: `bot-${i + 1}`,
    name: NAMES[i]!,
    bot: true,
    character: {
      coat: worn.has(coat) ? free.shift()! : coat,
      hatColor: (i * 3) % LOOKS.hatColor.length,
      hat: i % LOOKS.hat.length,
      skin: (i * 2) % LOOKS.skin.length,
    },
  }));
}
