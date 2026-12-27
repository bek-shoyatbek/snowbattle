import type { Box, GameMap, Vec3 } from './map.js';
import { PLAYER } from './player.js';

/*
 * Finds every place on a map that players can walk to. It is slow, so only tests use it:
 * those of the maps, and the one that makes the paths for the bots.
 */

/** Places are this far apart, and `x` and `z` in the results count in cells. */
export const CELL = 0.25;
const HALF = PLAYER.width / 2;
/** Boxes that only touch do not collide. */
export const EPSILON = 0.001;

export function boxesUnder(map: GameMap, x: number, z: number): Box[] {
  return map.solids.filter(
    ({ min, max }) =>
      x + HALF > min.x + EPSILON &&
      x - HALF < max.x - EPSILON &&
      z + HALF > min.z + EPSILON &&
      z - HALF < max.z - EPSILON,
  );
}

/** Where the feet end up when a player at height `y` walks here, or undefined if blocked. */
export function standAt(boxes: Box[], y: number): number | undefined {
  const reach = y + PLAYER.stepHeight + EPSILON;
  const feet = Math.max(...boxes.map(({ max }) => max.y).filter((top) => top <= reach));
  const head = Math.max(feet, y) + PLAYER.height;
  const blocked = boxes.some(({ min, max }) => max.y > feet + EPSILON && min.y < head - EPSILON);
  return blocked || feet === -Infinity ? undefined : feet;
}

export const key = (x: number, y: number, z: number) => `${x},${y.toFixed(2)},${z}`;

/** Every place a player can walk to from the first spawn, without jumping. */
export function explore(map: GameMap): Map<string, Vec3> {
  const columns = new Map<string, Box[]>();
  const column = (i: number, j: number) => {
    const id = `${i},${j}`;
    let boxes = columns.get(id);
    if (!boxes) columns.set(id, (boxes = boxesUnder(map, i * CELL, j * CELL)));
    return boxes;
  };

  const { position } = map.spawns[0]!;
  const start = { x: Math.round(position.x / CELL), y: position.y, z: Math.round(position.z / CELL) };
  const seen = new Map([[key(start.x, start.y, start.z), start]]);
  for (const { x, y, z } of seen.values()) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const feet = standAt(column(x + dx, z + dz), y);
      if (feet === undefined) continue;
      const next = { x: x + dx, y: feet, z: z + dz };
      const id = key(next.x, next.y, next.z);
      if (!seen.has(id)) seen.set(id, next);
    }
  }
  return seen;
}
