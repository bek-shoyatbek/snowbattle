import { MAPS } from '@snowbattle/shared';
import { expect, it } from 'vitest';
import { buildPaths } from './build-paths.js';
import { PathFinder, distance } from './paths.js';

it('has the paths of the maps as they are now. After changing a map, run `pnpm paths`', async () => {
  const lines = MAPS.map((map) => `  "${map.id}": ${JSON.stringify(buildPaths(map))}`);
  await expect(`{\n${lines.join(',\n')}\n}\n`).toMatchFileSnapshot('./paths.json');
}, 60_000);

it.each([
  ['forest', [0, 2]],
  ['house', [0, 3.25, 6.5]],
  ['castle', [0, 3, 4.5]],
  ['village', [0, 3.25, 4.45]],
] as const)('leads bots in %s from every spawn to all floors, at %j', (id, floors) => {
  const map = MAPS.find((one) => one.id === id)!;
  const paths = new PathFinder(id);
  for (const { position } of map.spawns) {
    const start = paths.nearest(position);
    expect(distance(paths.points[start]!, position)).toBeLessThan(2.5);
    for (const height of floors) {
      for (const side of [-1, 1]) {
        const goal = paths.points.findIndex(({ x, y }) => y === height && x * side > 0);
        expect(paths.route(start, goal).at(-1), `${height} m, side ${side}`).toBe(goal);
      }
    }
  }
});
