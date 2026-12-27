import { box, type Box, type GameMap } from '../map.js';

const SIZE = 24;
const WALL = 3;

/** Steps up along -z, from the ground to the platform. */
function stairs(): Box[] {
  const rise = 0.25;
  const run = 0.35;
  return Array.from({ length: 10 }, (_, i) =>
    box(-6, 0, 0.5 - i * run, 2.4, rise * (i + 1), run),
  );
}

/** A small yard for trying out movement: walls, crates, stairs and a platform. */
export const practice: GameMap = {
  id: 'practice',
  name: 'Practice yard',
  solids: [
    box(0, -1, 0, SIZE, 1, SIZE),
    box(0, 0, -SIZE / 2, SIZE, WALL, 0.5),
    box(0, 0, SIZE / 2, SIZE, WALL, 0.5),
    box(-SIZE / 2, 0, 0, 0.5, WALL, SIZE),
    box(SIZE / 2, 0, 0, 0.5, WALL, SIZE),
    ...stairs(),
    // Platform at the top of the stairs. There is room to walk under it.
    box(-6, 2.25, -4.825, 6, 0.25, 4),
    box(5, 0, -4, 1.5, 1, 1.5),
    box(6.5, 0, -4, 1.5, 2, 1.5),
    box(4, 0, 4, 4, 1.4, 0.5),
    box(0, 0, -7, 0.6, 3, 0.6),
  ],
  spawns: [
    { position: { x: 0, y: 0, z: 9 }, yaw: 0 },
    { position: { x: 0, y: 0, z: -10 }, yaw: Math.PI },
    { position: { x: 9, y: 0, z: 0 }, yaw: Math.PI / 2 },
    { position: { x: -9.5, y: 0, z: 5 }, yaw: -Math.PI / 2 },
  ],
};
