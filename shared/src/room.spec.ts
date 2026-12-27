import { describe, expect, it } from 'vitest';
import { findMap } from './maps/index.js';
import { ROOM, readRoom, roomCode, roomQuery } from './room.js';

function read(query: string) {
  const values = new Map(query.split('&').map((part) => part.split('=') as [string, string]));
  return readRoom({ get: (name) => values.get(name) ?? null });
}

describe('room links', () => {
  it('reads back every room it can make', () => {
    for (let first = 0; first < 256; first += 8) {
      const code = roomCode(Uint8Array.from({ length: 8 }, (_, i) => first + i));
      for (const mapId of ROOM.mapIds) {
        for (const locked of [true, false]) {
          expect(read(roomQuery({ code, mapId, locked }))).toEqual({ code, mapId, locked });
        }
      }
    }
  });

  it('ignores codes that are not valid and falls back to the first map', () => {
    expect(read('map=house')).toBeUndefined();
    expect(read('room=short&map=house')).toBeUndefined();
    expect(read('room=ABCDEFGH&map=house')).toBeUndefined();
    expect(read('room=abcdefgh&map=moon')).toMatchObject({ code: 'abcdefgh', mapId: ROOM.mapIds[0] });
  });

  it('only offers maps that exist and have a spawn for everyone', () => {
    for (const mapId of ROOM.mapIds) {
      expect(findMap(mapId)?.spawns.length).toBeGreaterThanOrEqual(ROOM.maxPlayers);
    }
  });
});
