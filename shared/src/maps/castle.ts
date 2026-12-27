import { box, type Box, type GameMap } from '../map.js';
import { border, fourSides, spawnsAtFourSides, span, stairLength, stairs, wall } from './build.js';

const SIZE = 46;
/** The castle walls are this thick, with a walkway on top. */
const THICK = 2;
const WALKWAY = 3;
const TOWER = 4.5;
/** From the middle of the courtyard to the inner side of the walls. */
const COURT = 11;
const OUTSIDE = COURT + THICK;
/** The towers stand on the corners, from here to `TOWER_OUT` along x and z. */
const TOWER_IN = 10.5;
const TOWER_OUT = 14.5;
const RAMPART = 0.4;
/** Low enough to jump over, and with a merlon on top high enough to sit behind. */
const RAMPART_LOW = 0.9;
const RAMPART_HIGH = 1.5;
const STAIR_WIDTH = THICK - RAMPART;

const merlon = (x: number, y: number, z: number, width: number, depth: number): Box =>
  box(x, y + RAMPART_LOW, z, width, RAMPART_HIGH - RAMPART_LOW, depth);

/** The middle of the ramparts on the walls and on the towers. */
const EDGE = OUTSIDE - RAMPART / 2;
const TOWER_EDGE = TOWER_OUT - RAMPART / 2;

/**
 * The solid boxes by what they are, so the client can give each its own look.
 * Each list has only the +x side, or its corner at +x and +z. `fourSides` adds the rest.
 */
export const castleParts = {
  ground: [box(0, -1, 0, SIZE + 2, 1, SIZE + 2)],
  border: border(SIZE, SIZE, 12),
  walls: fourSides([
    // With a gate in the middle
    ...wall('z', COURT + THICK / 2, -TOWER_IN, TOWER_IN, 0, WALKWAY, THICK, [
      { at: 0, width: 3, bottom: 0, top: 2.5 },
    ]),
    span(EDGE - RAMPART / 2, WALKWAY, -TOWER_IN, OUTSIDE, WALKWAY + RAMPART_LOW, TOWER_IN),
    ...[-9, -6, -3, 0, 3, 6, 9].map((z) => merlon(EDGE, WALKWAY, z, RAMPART, 1.4)),
  ]),
  towers: fourSides([
    span(TOWER_IN, 0, TOWER_IN, TOWER_OUT, TOWER, TOWER_OUT),
    span(TOWER_EDGE - RAMPART / 2, TOWER, TOWER_IN, TOWER_OUT, TOWER + RAMPART_LOW, TOWER_OUT),
    span(TOWER_IN, TOWER, TOWER_EDGE - RAMPART / 2, TOWER_EDGE - RAMPART / 2, TOWER + RAMPART_LOW, TOWER_OUT),
    merlon(TOWER_EDGE, TOWER, 11, RAMPART, 1),
    merlon(11, TOWER, TOWER_EDGE, 1, RAMPART),
    merlon(TOWER_OUT - 0.5, TOWER, TOWER_OUT - 0.5, 1, 1),
  ]),
  stairs: fourSides([
    // From the courtyard onto the wall, with a landing at the top
    ...stairs(COURT - STAIR_WIDTH / 2, 0, 2.2, 1, STAIR_WIDTH, WALKWAY),
    box(COURT - STAIR_WIDTH / 2, 0, 2.2 + stairLength(WALKWAY) + 0.8, STAIR_WIDTH, WALKWAY, 1.6),
    // From the wall onto the towers at both ends
    ...([1, -1] as const).flatMap((dir) =>
      stairs(
        COURT + STAIR_WIDTH / 2,
        WALKWAY,
        dir * (TOWER_IN - stairLength(TOWER - WALKWAY)),
        dir,
        STAIR_WIDTH,
        TOWER - WALKWAY,
      ),
    ),
  ]),
  /** A frozen fountain in the middle, on two steps. It hides one gate from the other. */
  steps: [box(0, 0, 0, 6.4, 0.35, 6.4), box(0, 0.35, 0, 4.4, 0.35, 4.4)],
  ice: [box(0, 0.7, 0, 1.8, 3.6, 1.8), ...fourSides([box(1.7, 0.7, 1.7, 0.5, 1.2, 0.5)])],
  snowWalls: fourSides([
    // Courtyard corners
    box(6.4, 0, 5.2, 0.7, 1.35, 2.4),
    // Outside
    box(16.8, 0, 7.6, 0.7, 1.35, 3.6),
    box(18.5, 0, -8.6, 0.7, 2.1, 3.2),
  ]),
  rocks: fourSides([box(17.6, 0, 13.4, 2.4, 1.4, 2)]),
  trunks: fourSides(
    ([[16.6, -10.6], [21, 9.6], [20.4, 18.6], [21.2, -3.6]] as const).map(([x, z]) =>
      box(x, 0, z, 0.7, 7, 0.7),
    ),
  ),
};

export const castle: GameMap = {
  id: 'castle',
  name: 'Snow castle',
  solids: Object.values(castleParts).flat(),
  spawns: spawnsAtFourSides([[-5.5, 20.5], [5.5, 20.5]]),
};
