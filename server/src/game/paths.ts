import type { Vec3 } from '@snowbattle/shared';
import paths from './paths.json' with { type: 'json' };

/** Metres above the ground. */
const UPSTAIRS = 1.9;

/** What `paths.json` has for each map. */
export interface Paths {
  points: number[][];
  /** Which points players can walk between in a straight line, in both directions. */
  links: number[][];
}

/** The ways over one map, for bots. */
export class PathFinder {
  readonly points: readonly Vec3[];
  /** The points on and near the ground, and those upstairs, on walls and on roofs. On a flat map both have all. */
  readonly low: readonly number[];
  readonly high: readonly number[];
  private readonly nextTo: { to: number; length: number }[][];

  /** A map without paths has no points, and bots stand still there. */
  constructor(mapId: string, { points, links }: Paths = (paths as Record<string, Paths>)[mapId] ?? { points: [], links: [] }) {
    this.points = points.map(([x, y, z]) => ({ x: x!, y: y!, z: z! }));
    const all = points.map((_, i) => i);
    const high = all.filter((i) => this.points[i]!.y >= UPSTAIRS);
    this.high = high.length > 0 ? high : all;
    this.low = all.filter((i) => high.length === 0 || this.points[i]!.y < UPSTAIRS);
    this.nextTo = points.map(() => []);
    for (const [a, b] of links as [number, number][]) {
      const length = distance(this.points[a]!, this.points[b]!);
      this.nextTo[a]!.push({ to: b, length });
      this.nextTo[b]!.push({ to: a, length });
    }
  }

  /** The point closest to `at`, if possible on the same floor. */
  nearest(at: Vec3): number {
    let best = -1;
    let least = Infinity;
    for (const [i, { x, y, z }] of this.points.entries()) {
      const away = (x - at.x) ** 2 + (z - at.z) ** 2 + 9 * (y - at.y) ** 2;
      if (away < least) [best, least] = [i, away];
    }
    return best;
  }

  /** The points on the shortest way, with both ends. It is empty when there is none of at most `limit` metres. */
  route(from: number, to: number, limit = Infinity): number[] {
    const reached = new Map([[from, { length: 0, before: -1 }]]);
    const open = new Set([from]);
    while (open.size > 0) {
      let at = -1;
      let least = Infinity;
      for (const i of open) {
        const { length } = reached.get(i)!;
        if (length < least) [at, least] = [i, length];
      }
      if (at === to) break;
      open.delete(at);
      for (const { to: next, length } of this.nextTo[at]!) {
        const total = least + length;
        if (total > limit || total >= (reached.get(next)?.length ?? Infinity)) continue;
        reached.set(next, { length: total, before: at });
        open.add(next);
      }
    }
    const route: number[] = [];
    if (!reached.has(to)) return route;
    for (let at = to; at !== -1; at = reached.get(at)!.before) route.unshift(at);
    return route;
  }
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
}
