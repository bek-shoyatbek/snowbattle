import { box, type Box, type GameMap } from '../map.js';
import {
  border,
  bothSides,
  door,
  opening,
  spawnsAtBothEnds,
  span,
  stairLength,
  stairs,
  table,
  wall,
  type Opening,
} from './build.js';

const YARD = { width: 48, depth: 44 };
const ROOM = 3;
/** Where the roofs begin. They rise from there to the ridge, one layer of snow after the other. */
const EAVES = ROOM + 0.25;
const LAYERS = 5;
const LAYER = { height: 0.3, inset: 0.6 };
const RIDGE = EAVES + (LAYERS - 1) * LAYER.height;
const WALL = 0.25;
const OVERHANG = 0.5;

interface Chalet {
  x: number;
  z: number;
  width: number;
  depth: number;
}

/** The two chalets at the +z side of the street. The others are the same ones turned around. */
const LARGE: Chalet = { x: -9, z: 8, width: 9, depth: 6.5 };
const SMALL: Chalet = { x: 8, z: 8, width: 8, depth: 6.5 };

/** `front` is towards the street and `back` away from it. Both sides get a window. */
function walls({ x, z, width, depth }: Chalet, front: Opening[], back: Opening[]): Box[] {
  const [w, d] = [width / 2, depth / 2];
  const ends = [x - w + WALL / 2, x + w - WALL / 2];
  return [
    ...wall('x', z - d + WALL / 2, x - w, x + w, 0, ROOM, WALL, front),
    ...wall('x', z + d - WALL / 2, x - w, x + w, 0, ROOM, WALL, back),
    ...ends.flatMap((at) => wall('z', at, z - d + WALL, z + d - WALL, 0, ROOM, WALL, [opening(z)])),
  ];
}

/** Layers that get narrower towards the ridge, each low enough to walk up. */
function roof({ x, z, width, depth }: Chalet): Box[] {
  return Array.from({ length: LAYERS }, (_, i) => {
    const height = i === 0 ? EAVES - ROOM : LAYER.height;
    const y = i === 0 ? ROOM : EAVES + (i - 1) * LAYER.height;
    return box(x, y, z, width + 2 * OVERHANG, height, depth + 2 * (OVERHANG - i * LAYER.inset));
  });
}

/** Against a side wall, and out through the roof. */
const chimney = ({ x, z, width }: Chalet, side: 1 | -1): Box =>
  box(x + side * (width / 2 - WALL - 0.5), 0, z + 1.7, 1, RIDGE + 1, 1);

const eavesBehind = ({ z, depth }: Chalet): number => z + depth / 2 + OVERHANG;
const PLANK = 0.15;

/** The solid boxes by what they are, so the client can give each its own look. */
export const villageParts = {
  ground: [box(0, -1, 0, YARD.width + 2, 1, YARD.depth + 2)],
  border: border(YARD.width, YARD.depth, 14),
  largeWalls: bothSides(
    walls(
      LARGE,
      [opening(LARGE.x - 2.8), door(LARGE.x), opening(LARGE.x + 2.8)],
      [opening(LARGE.x), door(LARGE.x + 2.8)],
    ),
  ),
  smallWalls: bothSides(
    walls(
      SMALL,
      [opening(SMALL.x - 2.5), door(SMALL.x), opening(SMALL.x + 2.5)],
      [door(SMALL.x - 2.5), opening(SMALL.x + 2.5)],
    ),
  ),
  roofs: bothSides([...roof(LARGE), ...roof(SMALL)]),
  chimneys: bothSides([chimney(LARGE, -1), chimney(SMALL, 1)]),
  /** Ways onto the roofs and between them. */
  wood: bothSides([
    ...stairs(LARGE.x - 2, 0, eavesBehind(LARGE) + stairLength(EAVES), -1, 1.6, EAVES),
    // From ridge to ridge, and over the street from eaves to eaves
    span(
      LARGE.x + LARGE.width / 2 + OVERHANG, RIDGE - PLANK, LARGE.z - 0.7,
      SMALL.x - SMALL.width / 2 - OVERHANG, RIDGE, LARGE.z + 0.7,
    ),
    box(-8.5, EAVES - PLANK, 0, 1.4, PLANK, 2 * (LARGE.z - LARGE.depth / 2 - OVERHANG)),
    // Indoors
    ...table(-7.4, 0, 6.4, 2.2, 1.1),
    box(-11.6, 0, 6, 1.2, 1.2, 1.2),
    box(5.6, 0, 6.2, 1.2, 1.2, 1.2),
    ...table(9.4, 0, 9.6, 1.8, 1),
    // A market stall in the street
    box(-5, 0, -1.6, 2.6, 1, 0.8),
    ...[-6.2, -3.8].flatMap((x) => [-2.5, -0.7].map((z) => box(x, 0, z, 0.15, 2.9, 0.15))),
  ]),
  stallRoofs: bothSides([box(-5, 2.9, -1.6, 3, 0.15, 2.4)]),
  /** Firewood behind the small chalets, to jump up onto the roof. */
  logs: bothSides(
    [2.4, 1.6, 0.8].map((height, i) => box(SMALL.x, 0, eavesBehind(SMALL) + 0.5 + i, 1.8, height, 1)),
  ),
  planter: [box(0, 0, 0, 2.6, 0.9, 2.6)],
  pylons: bothSides([box(-20, 0, 8.5, 0.5, 7, 0.5), box(-20, 0, -8.5, 0.5, 7, 0.5)]),
  snowWalls: bothSides([
    box(-13.6, 0, 1.2, 0.7, 1.35, 3.4),
    box(-17, 0, 6.5, 0.7, 1.35, 3.4),
    box(15.6, 0, 11.4, 3, 1.35, 0.7),
    box(-4.6, 0, 15.6, 3.4, 1.35, 0.7),
    box(-18.6, 0, -1.6, 0.7, 2.1, 3),
  ]),
  rocks: bothSides([box(12.6, 0, 16.4, 2.4, 1.5, 2), box(-15.8, 0, 16.6, 2, 1.3, 1.8)]),
  /** The first one is the big fir in the square. */
  trunks: [
    box(0, 0.9, 0, 0.9, 6.5, 0.9),
    ...bothSides(
      ([[-20.5, 18], [-8, 18.4], [8.4, 18.6], [18.6, 17.6], [21.6, 13.4], [-17.6, 12.4], [17.6, 4.6]] as const).map(
        ([x, z]) => box(x, 0, z, 0.7, 7, 0.7),
      ),
    ),
  ],
};

/** Boards inside the chalets, thin enough not to need a step. Players still stand on the ground. */
export const villageFloors = bothSides(
  [LARGE, SMALL].map(({ x, z, width, depth }) => box(x, -0.1, z, width - WALL, 0.12, depth - WALL)),
);

export const village: GameMap = {
  id: 'village',
  name: 'Ski village',
  solids: Object.values(villageParts).flat(),
  spawns: spawnsAtBothEnds([[-13, 20], [-4, 20], [4, 20], [13, 20]]),
};
