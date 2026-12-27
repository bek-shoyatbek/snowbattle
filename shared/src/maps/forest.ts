import { box, type GameMap } from '../map.js';
import { border, bothSides, spawnsAtBothEnds, span, stairLength, stairs } from './build.js';

const SIZE = 52;
const DECK = 2;
const DECK_HALF = 2.6;
/** High enough to jump over the rails without hitting the roof. */
const TOWER_ROOF = 5;

/** Tree spots on one half. The other half is the same layout turned around. */
const TREES = [
  [-22, 3], [-17, 5], [-12.5, 2.5], [-8, 6], [7.5, 3], [12, 6.5], [17, 2], [22, 5],
  [-20, 10], [-14, 11], [-4.5, 10.8], [3.5, 11], [9, 12], [15.5, 10.5], [21, 12],
  [-23, 16], [-16, 17], [-10, 15], [-1, 16], [6, 17], [12.5, 16], [19, 18],
  [-19, 22], [-7, 21], [2.5, 22.5], [10, 22], [23.5, 23],
] as const;

/** The solid boxes by what they are, so the client can give each its own look. */
export const forestParts = {
  ground: [box(0, -1, 0, SIZE + 2, 1, SIZE + 2)],
  border: border(SIZE, SIZE, 12),
  trunks: bothSides(TREES.map(([x, z]) => box(x, 0, z, 0.7, 7, 0.7))),
  rocks: bothSides([
    box(-10.5, 0, 8.5, 2.6, 1.5, 2),
    box(18.5, 0, 7, 2.4, 2.2, 2.8),
    box(12, 0, 1, 1.8, 1, 1.6),
    box(-21, 0, 13.5, 3, 1.9, 2),
    box(4, 0, 19.5, 2.2, 1.3, 1.8),
  ]),
  logs: bothSides([
    box(-15, 0, 7.8, 5, 0.8, 0.8),
    box(9.5, 0, 9, 0.8, 0.8, 4),
    box(-4, 0, 13, 4.5, 0.8, 0.8),
  ]),
  /** Packed snow. The low walls hide a body but let you throw over them. */
  snowWalls: bothSides([
    box(-3.2, 0, 7.9, 4, 1.35, 0.7),
    box(5.5, 0, 6.5, 3, 1.35, 0.7),
    box(6.65, 0, 7.6, 0.7, 1.35, 1.5),
    box(-13, 0, 14, 4, 1.35, 0.7),
    box(-14.65, 0, 15.1, 0.7, 1.35, 1.5),
    box(14, 0, 13.6, 4.5, 2.1, 0.7),
    box(-19.5, 0, 1, 0.7, 2.1, 4),
    box(0, 0, 19, 5, 1.35, 0.7),
  ]),
  /** The play tower in the middle, with stairs at opposite corners. */
  tower: [
    box(0, DECK - 0.2, 0, DECK_HALF * 2, 0.2, DECK_HALF * 2),
    box(0, TOWER_ROOF, 0, DECK_HALF * 2 + 0.6, 0.2, DECK_HALF * 2 + 0.6),
    ...bothSides([
      box(-2.45, 0, 2.45, 0.3, TOWER_ROOF, 0.3),
      box(2.45, 0, 2.45, 0.3, TOWER_ROOF, 0.3),
      ...stairs(-1.5, 0, DECK_HALF + stairLength(DECK), -1, 1.6, DECK),
      // Rails, open where the stairs arrive.
      span(-0.6, DECK, 2.5, 2.3, DECK + 0.95, 2.6),
      span(2.5, DECK, -2.3, 2.6, DECK + 0.95, 2.3),
    ]),
  ],
} as const;

export const forest: GameMap = {
  id: 'forest',
  name: 'Forest playground',
  solids: Object.values(forestParts).flat(),
  spawns: spawnsAtBothEnds([[-12, 24], [-4, 24.5], [6, 24.5], [16, 23.5]]),
};
