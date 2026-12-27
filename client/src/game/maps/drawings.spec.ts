import { findMap } from '@snowbattle/shared';
import { describe, expect, it } from 'vitest';
import { PAINTED } from '.';
import { placeDrawings } from './drawings';

describe.each(Object.entries(PAINTED))('drawings in %s', (id, walls) => {
  const { solids } = findMap(id)!;
  const spots = placeDrawings(walls, solids);

  it('has enough of them to notice', () => {
    expect(spots.length).toBeGreaterThan(12);
  });

  it('puts each one flat on a wall, with nothing in front', () => {
    for (const { x, y, z, turn, size } of spots) {
      const [outX, outZ] = [Math.sin(turn), Math.cos(turn)];
      const solidAt = (side: number, up: number, out: number) => {
        const [px, py, pz] = [x + outZ * side + outX * out, y + up, z + outX * side + outZ * out];
        return solids.some(
          ({ min, max }) => px > min.x && px < max.x && py > min.y && py < max.y && pz > min.z && pz < max.z,
        );
      };
      for (const side of [-0.49, 0, 0.49]) {
        for (const up of [-0.49, 0, 0.49]) {
          expect(solidAt(side * size, up * size, -0.05)).toBe(true);
          expect(solidAt(side * size, up * size, 0.1)).toBe(false);
        }
      }
    }
  });
});
