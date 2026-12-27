/** Everything a player can choose about how they look. */
export const LOOKS = {
  /** At least one for each player in a room, because no two there wear the same. */
  coat: ['#d9483b', '#2f7dc4', '#edb21f', '#7a52b3', '#2e9a6b', '#e57fb0', '#2f3640', '#35c4c9'],
  /** For the scarf, mittens and goggles too. */
  hatColor: ['#27496d', '#f08a24', '#3a3f4a', '#b6d334', '#f7d94c', '#1f8f8a', '#e5483b', '#8e2f4f'],
  hat: ['bobble', 'ears', 'flaps', 'crown'],
  skin: ['#f0c8a4', '#d9a577', '#b07b4f', '#8a5a3a', '#5e3c28'],
} as const;

export type Look = keyof typeof LOOKS;

/** For each look, the place in its list. */
export type Character = Record<Look, number>;

export const LOOK_NAMES = Object.keys(LOOKS) as Look[];

/** Returns undefined unless every look is one of those in `LOOKS`. */
export function readCharacter(value: unknown): Character | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const read = {} as Character;
  for (const look of LOOK_NAMES) {
    const index = (value as Record<string, unknown>)[look];
    if (typeof index !== 'number' || !(index in LOOKS[look])) return undefined;
    read[look] = index;
  }
  return read;
}
