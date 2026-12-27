import { describe, expect, it } from 'vitest';
import { LOOKS, readCharacter } from './character.js';
import { ROOM } from './room.js';

describe('readCharacter', () => {
  const character = { coat: 1, hatColor: 2, hat: 3, skin: 4 };

  it('keeps only the looks', () => {
    expect(readCharacter({ ...character, extra: 'x' })).toEqual(character);
  });

  it.each([undefined, null, 'red', {}, { ...character, hat: 4 }, { ...character, coat: -1 },
    { ...character, coat: 0.5 }, { ...character, coat: '1' }, { ...character, coat: NaN }])(
    'refuses %j',
    (value) => expect(readCharacter(value)).toBeUndefined(),
  );
});

it('has a different coat for everyone in a full room', () => {
  expect(new Set(LOOKS.coat).size).toBeGreaterThanOrEqual(ROOM.maxPlayers);
});
