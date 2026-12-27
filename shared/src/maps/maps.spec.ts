import { describe, expect, it } from 'vitest';
import type { Box, GameMap } from '../map.js';
import { stepMovement, type MoveState } from '../movement.js';
import { PLAYER } from '../player.js';
import { forest } from './forest.js';
import { house, houseParts } from './house.js';
import { MAPS } from './index.js';

const CELL = 0.25;
const HALF = PLAYER.width / 2;
/** Boxes that only touch do not collide. */
const EPSILON = 0.001;

function boxesUnder(map: GameMap, x: number, z: number): Box[] {
  return map.solids.filter(
    ({ min, max }) =>
      x + HALF > min.x + EPSILON &&
      x - HALF < max.x - EPSILON &&
      z + HALF > min.z + EPSILON &&
      z - HALF < max.z - EPSILON,
  );
}

/** Where the feet end up when a player at height `y` walks here, or undefined if blocked. */
function standAt(boxes: Box[], y: number): number | undefined {
  const reach = y + PLAYER.stepHeight + EPSILON;
  const feet = Math.max(...boxes.map(({ max }) => max.y).filter((top) => top <= reach));
  const head = Math.max(feet, y) + PLAYER.height;
  const blocked = boxes.some(({ min, max }) => max.y > feet + EPSILON && min.y < head - EPSILON);
  return blocked || feet === -Infinity ? undefined : feet;
}

const key = (x: number, y: number, z: number) => `${x},${y.toFixed(2)},${z}`;

/** Every place a player can walk to from the first spawn, without jumping. */
function explore(map: GameMap): Map<string, { x: number; y: number; z: number }> {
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

describe.each(MAPS.map((map) => [map.id, map] as const))('map %s', (_, map) => {
  const reached = explore(map);

  it('has only well-formed boxes', () => {
    for (const { min, max } of map.solids) {
      expect(max.x > min.x && max.y > min.y && max.z > min.z).toBe(true);
    }
  });

  it('lets every player walk from their spawn to every other spawn', () => {
    for (const { position } of map.spawns) {
      expect(standAt(boxesUnder(map, position.x, position.z), position.y)).toBe(position.y);
      const x = Math.round(position.x / CELL);
      const z = Math.round(position.z / CELL);
      expect(reached.has(key(x, position.y, z)), JSON.stringify(position)).toBe(true);
    }
  });

  it('keeps players inside', () => {
    const ground = map.solids[0]!;
    for (const { x, y, z } of reached.values()) {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(Math.abs(x * CELL)).toBeLessThan(ground.max.x);
      expect(Math.abs(z * CELL)).toBeLessThan(ground.max.z);
    }
  });
});

it.each([
  ['forest', [0, 2]],
  ['house', [0, 3.25, 6.5]],
] as const)('%s has walkable floors at %j', (id, floors) => {
  const reached = [...explore(MAPS.find((map) => map.id === id)!).values()];
  for (const height of floors) {
    const spots = reached.filter(({ y }) => y === height);
    // At least 10 square metres on each side of the map.
    expect(spots.filter(({ x }) => x < 0).length * CELL ** 2).toBeGreaterThan(10);
    expect(spots.filter(({ x }) => x > 0).length * CELL ** 2).toBeGreaterThan(10);
  }
});

it.each([
  // Starting spot, direction to run in, and the floor that leads to.
  { name: 'ground floor, west', x: -10.05, y: 0, z: 3.2, yaw: 0, top: 3.25 },
  { name: 'ground floor, east', x: 10.05, y: 0, z: -3.2, yaw: Math.PI, top: 3.25 },
  { name: 'first floor, west', x: -4.1, y: 3.25, z: -6.8, yaw: Math.PI, top: 6.5 },
  { name: 'first floor, east', x: 4.1, y: 3.25, z: 6.8, yaw: 0, top: 6.5 },
])('lets a player run up the house stairs: $name', ({ x, y, z, yaw, top }) => {
  let state: MoveState = {
    position: { x, y, z },
    velocity: { x: 0, y: 0, z: 0 },
    grounded: true,
  };
  for (let i = 0; i < 90; i++) {
    state = stepMovement(house, state, { forward: 1, right: 0, jump: false, yaw });
    expect(state.grounded).toBe(true);
  }
  expect(state.position.y).toBeCloseTo(top);
});

/** Holds forwards and jump for four seconds and returns every state on the way. */
function leap(map: GameMap, x: number, y: number, z: number, yaw: number): MoveState[] {
  let state: MoveState = { position: { x, y, z }, velocity: { x: 0, y: 0, z: 0 }, grounded: true };
  return Array.from({ length: 240 }, () => {
    state = stepMovement(map, state, { forward: 1, right: 0, jump: true, yaw });
    return state;
  });
}

const SILL = 1;
/** Every house window: the piece of wall below it, and the way out through it. */
const windows = houseParts.outerWalls
  .filter(({ min, max }) => max.y - min.y === SILL)
  .map(({ min, max }) => {
    const x = (min.x + max.x) / 2;
    const z = (min.z + max.z) / 2;
    const alongX = max.x - min.x > max.z - min.z;
    const out = alongX ? { x: 0, z: Math.sign(z) } : { x: Math.sign(x), z: 0 };
    return { name: `${x.toFixed(1)}, ${min.y}, ${z.toFixed(1)}`, x, y: min.y, z, out };
  });

it('finds all the house windows', () => {
  expect(windows).toHaveLength(28);
});

it.each(windows)('lets a player jump out of the window at $name', ({ x, y, z, out }) => {
  const inside = { x: x - out.x * 0.6, z: z - out.z * 0.6 };
  // Furniture under a window is something to climb on, but must not fill it.
  const tops = boxesUnder(house, inside.x, inside.z).map(({ max }) => max.y);
  const feet = Math.max(...tops.filter((top) => top <= y + SILL));
  const path = leap(house, inside.x, feet, inside.z, Math.atan2(-out.x, -out.z));

  const landed = path.find(
    ({ position, grounded }) =>
      grounded && (position.x - x) * out.x + (position.z - z) * out.z > 0.5,
  );
  expect(landed?.position.y).toBeLessThan(y + SILL);
});

it.each([
  { name: 'terrace, long side', map: house, x: -8, y: 6.5, z: 1, yaw: Math.PI / 2 },
  { name: 'terrace, short side', map: house, x: -8, y: 6.5, z: 5, yaw: Math.PI },
  { name: 'forest tower, side', map: forest, x: 1, y: 2, z: 0, yaw: -Math.PI / 2 },
  { name: 'forest tower, front', map: forest, x: 1, y: 2, z: 0.5, yaw: Math.PI },
])('lets a player jump off, but not out of the map: $name', ({ map, x, y, z, yaw }) => {
  const { max } = map.solids[0]!;
  // Turned around, the same jump leaves from the other side.
  for (const [side, turn] of [[1, 0], [-1, Math.PI]] as const) {
    const path = leap(map, side * x, y, side * z, yaw + turn);
    expect(path.some(({ grounded, position }) => grounded && position.y === 0)).toBe(true);
    for (const { position } of path) {
      expect(Math.abs(position.x)).toBeLessThan(max.x - 1);
      expect(Math.abs(position.z)).toBeLessThan(max.z - 1);
    }
  }
});
