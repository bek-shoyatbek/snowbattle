import { box, type Box, type Spawn } from '../map.js';

const RISE = 0.25;
/** Not 0.35: that is exactly three steps of running, which then stops at the edge of a stair now and again. */
const RUN = 0.36;

/** Length on the floor of a staircase that climbs `height`. */
export const stairLength = (height: number): number => (height / RISE) * RUN;

/** Stairs whose first step starts at `z` and which climb towards `dir` along z. */
export function stairs(
  x: number,
  y: number,
  z: number,
  dir: 1 | -1,
  width: number,
  height: number,
): Box[] {
  return Array.from({ length: height / RISE }, (_, i) =>
    box(x, y, z + dir * (i + 0.5) * RUN, width, RISE * (i + 1), RUN),
  );
}

/** A box between two corners. */
export function span(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box {
  return { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } };
}

/** Cuts the footprint of every hole out of a floor. */
export function floor(slab: Box, holes: readonly Box[]): Box[] {
  return holes.reduce<Box[]>(
    (pieces, hole) => pieces.flatMap((piece) => cut(piece, hole)),
    [slab],
  );
}

function cut({ min, max }: Box, hole: Box): Box[] {
  const x0 = Math.max(min.x, hole.min.x);
  const x1 = Math.min(max.x, hole.max.x);
  const z0 = Math.max(min.z, hole.min.z);
  const z1 = Math.min(max.z, hole.max.z);
  if (x0 >= x1 || z0 >= z1) return [{ min, max }];
  return [
    span(min.x, min.y, min.z, x0, max.y, max.z),
    span(x1, min.y, min.z, max.x, max.y, max.z),
    span(x0, min.y, min.z, x1, max.y, z0),
    span(x0, min.y, z1, x1, max.y, max.z),
  ].filter((b) => b.max.x > b.min.x && b.max.z > b.min.z);
}

/** A gap in a wall, centred on `at`. Heights are measured from the foot of the wall. */
export interface Opening {
  at: number;
  width: number;
  bottom: number;
  top: number;
}

export const door = (at: number, width = 1.3): Opening => ({ at, width, bottom: 0, top: 2.4 });
/** A window. Players can jump onto the sill, and the top leaves room for their head. */
export const opening = (at: number, width = 1.7): Opening => ({ at, width, bottom: 1, top: 2.9 });

/** A wall that runs along `axis` from `from` to `to`, at `at` on the other axis. */
export function wall(
  axis: 'x' | 'z',
  at: number,
  from: number,
  to: number,
  y: number,
  height: number,
  thickness: number,
  openings: readonly Opening[] = [],
): Box[] {
  const half = thickness / 2;
  const piece = (a: number, b: number, bottom: number, top: number): Box =>
    axis === 'x'
      ? span(a, y + bottom, at - half, b, y + top, at + half)
      : span(at - half, y + bottom, a, at + half, y + top, b);

  const pieces: Box[] = [];
  let start = from;
  for (const gap of openings.toSorted((a, b) => a.at - b.at)) {
    const left = gap.at - gap.width / 2;
    const right = gap.at + gap.width / 2;
    pieces.push(piece(start, left, 0, height), piece(left, right, gap.top, height));
    if (gap.bottom > 0) pieces.push(piece(left, right, 0, gap.bottom));
    start = right;
  }
  pieces.push(piece(start, to, 0, height));
  return pieces;
}

export function table(x: number, y: number, z: number, width: number, depth: number): Box[] {
  const legs = [-1, 1].flatMap((i) =>
    [-1, 1].map((j) => box(x + i * (width / 2 - 0.1), y, z + j * (depth / 2 - 0.1), 0.12, 0.8, 0.12)),
  );
  return [box(x, y + 0.8, z, width, 0.1, depth), ...legs];
}

/** Invisible walls around a `width` by `depth` play area centred on the origin. */
export function border(width: number, depth: number, height: number): Box[] {
  return [
    box(0, 0, -depth / 2 - 0.5, width + 2, height, 1),
    box(0, 0, depth / 2 + 0.5, width + 2, height, 1),
    box(-width / 2 - 0.5, 0, 0, 1, height, depth),
    box(width / 2 + 0.5, 0, 0, 1, height, depth),
  ];
}

/** The boxes plus a copy turned half a circle around the origin, so both ends are equal. */
export function bothSides(boxes: readonly Box[]): Box[] {
  return [
    ...boxes,
    ...boxes.map(({ min, max }) => span(-max.x, min.y, -max.z, -min.x, max.y, -min.z)),
  ];
}

/** A quarter turn to the left around the origin, so that +z becomes +x. */
const quarterTurn = (boxes: readonly Box[]): Box[] =>
  boxes.map(({ min, max }) => span(min.z, min.y, -max.x, max.z, max.y, -min.x));

/** The boxes on all four sides of the origin, so every side is equal. */
export const fourSides = (boxes: readonly Box[]): Box[] => bothSides([...boxes, ...quarterTurn(boxes)]);

/** Spawns at the +z end facing the middle, plus the same spots at the other end. */
export function spawnsAtBothEnds(spots: readonly (readonly [x: number, z: number])[]): Spawn[] {
  return spots.flatMap(([x, z]) => [
    { position: { x, y: 0, z }, yaw: 0 },
    { position: { x: -x, y: 0, z: -z }, yaw: Math.PI },
  ]);
}

/** The same as `spawnsAtBothEnds`, at all four sides. */
export function spawnsAtFourSides(spots: readonly (readonly [x: number, z: number])[]): Spawn[] {
  return spawnsAtBothEnds(spots).flatMap(({ position: { x, y, z }, yaw }) => [
    { position: { x, y, z }, yaw },
    { position: { x: z, y, z: -x }, yaw: yaw + Math.PI / 2 },
  ]);
}
