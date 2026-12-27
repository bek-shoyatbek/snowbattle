import { box, type Box, type GameMap } from '../map.js';
import {
  border,
  bothSides,
  door,
  floor,
  opening,
  spawnsAtBothEnds,
  span,
  stairLength,
  stairs,
  wall,
} from './build.js';

const YARD = { width: 44, depth: 38 };
/** From one floor to the next. */
const STOREY = 3.25;
const SLAB = 0.25;
const ROOM = STOREY - SLAB;
const OUTER = 0.3;
const INNER = 0.2;
/** The outer walls stand at x = ±11 and z = ±8, the top floor's at x = ±5. */
const X = 11;
const Z = 8;
const TOP_X = 5;
const FIRST = STOREY;
const SECOND = STOREY * 2;
const ROOF = STOREY * 3;

/** Low enough to jump off the terraces. */
const PARAPET = 1;

const STAIR_WIDTH = 1.6;
const RUN = stairLength(STOREY);
const inX = X - OUTER / 2;
const inZ = Z - OUTER / 2;

/** One staircase of each pair. The other is the same one turned around. */
const LOWER = { x: -inX + STAIR_WIDTH / 2, z: 2.5 };
const UPPER = { x: -TOP_X + INNER / 2 + STAIR_WIDTH / 2, z: -6 };
const lowerHole = bothSides([box(LOWER.x, 0, LOWER.z - RUN / 2, STAIR_WIDTH, 1, RUN)]);
const upperHole = bothSides([box(UPPER.x, 0, UPPER.z + RUN / 2, STAIR_WIDTH, 1, RUN)]);

/** Keeps people from walking into a stairwell: along its open side and its deep end. */
function rails(x: number, y: number, z: number, dir: 1 | -1): Box[] {
  const side = x + STAIR_WIDTH / 2;
  const end = z + dir * RUN;
  return [
    span(side, y, Math.min(z, end), side + 0.1, y + 0.95, Math.max(z, end)),
    box(x, y, z - dir * 0.05, STAIR_WIDTH, 0.95, 0.1),
  ];
}

function table(x: number, y: number, z: number, width: number, depth: number): Box[] {
  const legs = [-1, 1].flatMap((i) =>
    [-1, 1].map((j) => box(x + i * (width / 2 - 0.1), y, z + j * (depth / 2 - 0.1), 0.12, 0.8, 0.12)),
  );
  return [box(x, y + 0.8, z, width, 0.1, depth), ...legs];
}

/** The solid boxes by what they are, so the client can give each its own look. */
export const houseParts = {
  ground: [box(0, -1, 0, YARD.width + 2, 1, YARD.depth + 2)],
  border: border(YARD.width, YARD.depth, 16),
  outerWalls: bothSides([
    // Ground floor
    ...wall('x', Z, -X - OUTER / 2, X + OUTER / 2, 0, STOREY, OUTER, [
      opening(-8), door(0, 2.2), opening(-3.2), opening(3.2), opening(8),
    ]),
    ...wall('z', -X, -inZ, inZ, 0, STOREY, OUTER, [opening(-5.2), door(6.2)]),
    // First floor
    ...wall('x', Z, -X - OUTER / 2, X + OUTER / 2, FIRST, STOREY, OUTER, [
      opening(-8), opening(-2), opening(2), opening(8),
    ]),
    ...wall('z', -X, -inZ, inZ, FIRST, STOREY, OUTER, [opening(-5.2), opening(6.2)]),
    // Second floor, with a terrace on each side
    ...wall('x', Z, -TOP_X - INNER / 2, TOP_X + INNER / 2, SECOND, STOREY, OUTER, [
      opening(-2.2, 2.4), opening(2.2, 2.4),
    ]),
    ...wall('z', -TOP_X, -inZ, inZ, SECOND, STOREY, INNER, [door(3), opening(6)]),
  ]),
  parapets: bothSides([
    ...wall('z', -X, -inZ, inZ, SECOND, PARAPET, OUTER),
    ...wall('x', Z, -X - OUTER / 2, -TOP_X - INNER / 2, SECOND, PARAPET, OUTER),
    ...wall('x', Z, TOP_X + INNER / 2, X + OUTER / 2, SECOND, PARAPET, OUTER),
  ]),
  innerWalls: [
    ...bothSides([
      ...wall('z', -TOP_X, -inZ, inZ, 0, ROOM, INNER, [door(-5), door(3.3), door(6.2)]),
      ...wall('x', 4.3, -inX, -TOP_X - INNER / 2, 0, ROOM, INNER, [door(-7.5)]),
      ...wall('z', -TOP_X, -inZ, inZ, FIRST, ROOM, INNER, [door(-7), door(3.3)]),
      ...wall('x', 4.3, -inX, -TOP_X - INNER / 2, FIRST, ROOM, INNER, [door(-7.5)]),
      ...wall('x', 0, -TOP_X + INNER / 2, -0.8, FIRST, ROOM, INNER, [door(-2.2)]),
    ]),
  ],
  chimney: [
    box(0, 0, 0, 1.6, ROOM, 1.6),
    box(0, FIRST, 0, 1.6, ROOM, 1.6),
    box(0, SECOND, 0, 1.6, ROOM, 1.6),
  ],
  floors: [
    ...floor(span(-inX, FIRST - SLAB, -inZ, inX, FIRST, inZ), lowerHole),
    ...floor(span(-inX, SECOND - SLAB, -inZ, inX, SECOND, inZ), upperHole),
  ],
  roof: [span(-TOP_X + INNER / 2, ROOF - SLAB, -inZ, TOP_X - INNER / 2, ROOF, inZ)],
  stairs: bothSides([
    ...stairs(LOWER.x, 0, LOWER.z, -1, STAIR_WIDTH, STOREY),
    ...stairs(UPPER.x, FIRST, UPPER.z, 1, STAIR_WIDTH, STOREY),
  ]),
  rails: bothSides([
    ...rails(LOWER.x, FIRST, LOWER.z, -1),
    ...rails(UPPER.x, SECOND, UPPER.z, 1),
  ]),
  /** Tables, shelves, counters and crates. */
  wood: [
    // Hall
    ...table(-2.6, 0, 3.6, 2.4, 1.3),
    ...table(2.6, 0, -3.6, 2.4, 1.3),
    box(-4.65, 0, 0, 0.5, 2.2, 2.4),
    box(4.65, 0, 0, 0.5, 2.2, 2.4),
    // Kitchen, then the workshop at the other end
    box(-8.2, 0, 7.55, 3, 1, 0.6),
    box(-8, 0, 5.9, 1.8, 1, 0.9),
    box(7.4, 0, -6.2, 1.2, 1.2, 1.2),
    box(8.7, 0, -6.4, 1.2, 1.2, 1.2),
    box(8, 1.2, -6.3, 1.1, 1.1, 1.1),
    // Side rooms, next to the windows
    box(-6.1, 0, -7.6, 1.9, 2.2, 0.5),
    box(6.1, 0, 7.6, 1.9, 2.2, 0.5),
    // Bedrooms and landings
    box(-5.4, FIRST, 6.5, 0.5, 2.2, 1.6),
    box(5.4, FIRST, -6.5, 0.5, 2.2, 1.6),
    ...table(2.4, FIRST, 3.8, 1.2, 2),
    ...table(-1.2, FIRST, -3.8, 1.2, 2),
    // Top floor and terraces
    box(-2.8, SECOND, 5.2, 1.2, 1.2, 1.2),
    box(2.8, SECOND, -5.2, 1.2, 1.2, 1.2),
    box(0.6, SECOND, 4.2, 2.4, 1.2, 0.6),
    box(-0.6, SECOND, -4.2, 2.4, 1.2, 0.6),
    box(-8, SECOND, -2, 1.2, 1.2, 1.2),
    box(8, SECOND, 2, 1.2, 1.2, 1.2),
  ],
  /** Sofas and beds. */
  fabric: [
    box(2.7, 0, 3.6, 2.6, 0.45, 1),
    box(2.7, 0, 4.25, 2.6, 1, 0.3),
    box(-2.7, 0, -3.6, 2.6, 0.45, 1),
    box(-2.7, 0, -4.25, 2.6, 1, 0.3),
    box(-7.4, 0, -4, 1, 1, 2.6),
    box(7.4, 0, 4, 1, 1, 2.6),
    box(-9.7, FIRST, 6.6, 2, 0.65, 1.6),
    box(9.7, FIRST, -6.6, 2, 0.65, 1.6),
    box(-7.4, FIRST, -5.2, 1, 1, 2.6),
    box(7.4, FIRST, 5.2, 1, 1, 2.6),
  ],
  trunks: bothSides([
    box(-18, 0, 5, 0.7, 7, 0.7),
    box(-14.5, 0, 14.5, 0.7, 7, 0.7),
    box(16.5, 0, 12, 0.7, 7, 0.7),
    box(19.5, 0, 3, 0.7, 7, 0.7),
  ]),
  snowWalls: bothSides([
    box(-4.5, 0, 13, 4, 1.35, 0.7),
    box(5.5, 0, 12, 4, 1.35, 0.7),
    box(-15.5, 0, 9, 0.7, 1.35, 4),
    box(15, 0, 6.5, 3.5, 2.1, 0.7),
    box(-16.5, 0, -1, 3, 1.35, 0.7),
  ]),
};

export const house: GameMap = {
  id: 'house',
  name: 'Snowed-in house',
  solids: Object.values(houseParts).flat(),
  spawns: spawnsAtBothEnds([[-12, 17], [-4, 17.5], [4, 17.5], [12, 17]]),
};
