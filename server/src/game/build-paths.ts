import { CELL, PLAYER, STEP_SECONDS, explore, stepMovement, type GameMap, type MoveState, type Vec3 } from '@snowbattle/shared';
import { distance, type Paths } from './paths.js';

/*
 * Works out the paths that bots walk on, from nothing but the map. It takes seconds, so only
 * `paths.spec.ts` uses it, and the result is kept in `paths.json`.
 */

/** Every place has a point of a path at most this far away, in a straight line. */
const REACH = 2.5;
/** Longest straight piece of a path. */
const LONGEST = 4.5;
/** A shortcut is left out when the way without it is at most this many times longer. */
const DETOUR = 1.2;
/** Paths prefer places with this much free space on every side of the body. */
const FREE = 0.5;
/** Bots don't walk exactly on the line, so it has to work from this far beside it too. */
const BESIDE = 0.15;

export function buildPaths(map: GameMap): Paths {
  const places = [...explore(map).values()].map(({ x, y, z }) => ({ x: x * CELL, y, z: z * CELL }));
  /** A number for each spot, because looking up text is slow. */
  const spot = (x: number, z: number) => Math.round(x / CELL) * 10_000 + Math.round(z / CELL);
  const columns = Map.groupBy(places, ({ x, z }) => spot(x, z));
  /** The place at a spot that is one step or less away from height `y`. */
  const near = (x: number, y: number, z: number) =>
    columns.get(spot(x, z))?.find((place) => Math.abs(place.y - y) <= PLAYER.stepHeight);
  const isStraight = (from: Vec3, to: Vec3) => {
    const pieces = Math.ceil(distance(from, to) / (CELL / 2));
    let { y } = from;
    for (let i = 1; i <= pieces; i++) {
      const share = i / pieces;
      const place = near(from.x + (to.x - from.x) * share, y, from.z + (to.z - from.z) * share);
      if (!place) return false;
      y = place.y;
    }
    return y === to.y;
  };
  const isRoomy = ({ x, y, z }: Vec3) =>
    [-FREE, 0, FREE].every((dx) => [-FREE, 0, FREE].every((dz) => near(x + dx, y, z + dz)));

  const points: Vec3[] = [];
  /** For each place, a point that is a straight walk away. */
  const pointFor = new Map<Vec3, number>();
  for (const candidates of [places.filter(isRoomy), places]) {
    for (const candidate of candidates) {
      if (pointFor.has(candidate)) continue;
      for (const place of places) {
        if (!pointFor.has(place) && distance(place, candidate) <= REACH && isStraight(place, candidate)) {
          pointFor.set(place, points.length);
        }
      }
      points.push(candidate);
    }
  }

  const tried = new Map<number, boolean>();
  const canWalk = (a: number, b: number) => {
    const id = a * 10_000 + b;
    let can = tried.get(id);
    if (can === undefined) {
      const [from, to] = [points[a]!, points[b]!];
      tried.set(id, (can = isStraight(from, to) && walks(map, from, to) && walks(map, to, from)));
    }
    return can;
  };
  for (;;) {
    const links = link(points, canWalk);
    const areas = areasOf(points.length, links);
    // Where two areas touch, both sides of the border become points too.
    const joined = new Set<string>();
    const count = points.length;
    for (const place of places) {
      for (const next of [near(place.x + CELL, place.y, place.z), near(place.x, place.y, place.z + CELL)]) {
        if (!next) continue;
        const border = [areas[pointFor.get(place)!]!, areas[pointFor.get(next)!]!].sort((a, b) => a - b);
        if (border[0] === border[1] || joined.has(border.join())) continue;
        const added = [place, next].filter((one) => !points.includes(one));
        if (added.length === 0) continue;
        joined.add(border.join());
        points.push(...added);
      }
    }
    if (points.length === count) return largestArea(points, links, areas);
  }
}

/** Links points that players can walk between, shortest first, and leaves out those that save little. */
function link(points: readonly Vec3[], canWalk: (a: number, b: number) => boolean): [number, number][] {
  const pairs = points
    .flatMap((a, i) => points.slice(i + 1).map((b, j) => ({ i, j: i + 1 + j, length: distance(a, b) })))
    .filter(({ length }) => length <= LONGEST)
    .sort((a, b) => a.length - b.length);
  const links: [number, number][] = [];
  const nextTo: { to: number; length: number }[][] = points.map(() => []);
  for (const { i, j, length } of pairs) {
    if (isWithin(nextTo, i, j, length * DETOUR) || !canWalk(i, j)) continue;
    links.push([i, j]);
    nextTo[i]!.push({ to: j, length });
    nextTo[j]!.push({ to: i, length });
  }
  return links;
}

/** Whether there already is a way from `from` to `to` that is at most `limit` long. */
function isWithin(nextTo: { to: number; length: number }[][], from: number, to: number, limit: number): boolean {
  const best = new Map([[from, 0]]);
  const open = [from];
  for (let at = open.pop(); at !== undefined; at = open.pop()) {
    for (const { to: next, length } of nextTo[at]!) {
      const total = best.get(at)! + length;
      if (total > limit || total >= (best.get(next) ?? Infinity)) continue;
      if (next === to) return true;
      best.set(next, total);
      open.push(next);
    }
  }
  return false;
}

/** For each point, the lowest point that a path leads to from there. */
function areasOf(count: number, links: readonly [number, number][]): number[] {
  const areas = Array.from({ length: count }, (_, i) => i);
  const root = (i: number): number => (areas[i] === i ? i : (areas[i] = root(areas[i]!)));
  for (const [a, b] of links) {
    const [low, high] = [root(a), root(b)].sort((x, y) => x - y) as [number, number];
    areas[high] = low;
  }
  return areas.map((_, i) => root(i));
}

/** Runs the real movement along a line, normally and sprinting, from the middle and from beside it. */
function walks(map: GameMap, from: Vec3, to: Vec3): boolean {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  // Only what is close, because checking the whole map takes most of the time.
  const solids = map.solids.filter((solid) =>
    (['x', 'y', 'z'] as const).every(
      (axis) => solid.min[axis] < Math.max(from[axis], to[axis]) + 3 && solid.max[axis] > Math.min(from[axis], to[axis]) - 3,
    ),
  );
  const side = { x: ((to.z - from.z) / length) * BESIDE, z: ((from.x - to.x) / length) * BESIDE };
  return [-1, 0, 1].every((beside) =>
    [false, true].every((sprint) => {
      let state: MoveState = {
        position: { x: from.x + side.x * beside, y: from.y, z: from.z + side.z * beside },
        velocity: { x: 0, y: 0, z: 0 },
        grounded: true,
        crouching: false,
      };
      const steps = (length / PLAYER.runSpeed / STEP_SECONDS) * 1.2 + 10;
      for (let i = 0; i < steps; i++) {
        const { x, y, z } = state.position;
        if (Math.hypot(to.x - x, to.z - z) < 0.3 && Math.abs(to.y - y) <= PLAYER.stepHeight) return true;
        const yaw = Math.atan2(x - to.x, z - to.z);
        state = stepMovement({ ...map, solids }, state, { forward: 1, right: 0, jump: false, crouch: false, sprint, yaw });
        // Not over gaps, which only work now and then.
        if (!state.grounded) return false;
      }
      return false;
    }),
  );
}

/** Keeps the largest area, in the form that `paths.json` has. */
function largestArea(points: readonly Vec3[], links: readonly [number, number][], areas: readonly number[]): Paths {
  const sizes = Map.groupBy(areas, (area) => area);
  const [largest] = [...sizes].sort(([, a], [, b]) => b.length - a.length)[0]!;
  const kept = points.flatMap((_, i) => (areas[i] === largest ? [i] : []));
  const place = new Map(kept.map((old, i) => [old, i]));
  return {
    points: kept.map((i) => [points[i]!.x, points[i]!.y, points[i]!.z]),
    links: links.filter(([a]) => place.has(a)).map(([a, b]) => [place.get(a)!, place.get(b)!]),
  };
}
