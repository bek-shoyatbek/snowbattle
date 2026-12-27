import { MAPS, ROOM, SNOWBALL, box, findMap, type BotLevel, type GameMap, type Vec3 } from '@snowbattle/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bot } from './bot.js';
import { botsFor } from './bots.js';
import { PathFinder } from './paths.js';
import { World } from './world.js';

const LOOK = { coat: 0, hatColor: 0, hat: 0, skin: 0 };

beforeEach(() => {
  // The same numbers every time, from 0 to 1.
  let seed = 7;
  vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
});
afterEach(() => vi.restoreAllMocks());

describe('Bot', () => {
  it.each([
    ['forest', 2],
    ['house', 6.5],
    ['castle', 4.5],
    ['village', 4.45],
  ] as const)('walks around %s without getting stuck, also up at %d m', (id, top) => {
    const world = new World(findMap(id)!);
    world.addPlayer('a', 'Idle', LOOK);
    world.addBot('b', 'Bot', LOOK, 'normal');
    // Out of the game, so that the bot has nobody to fight.
    world['players'].get('a')!.outFor = Infinity;
    const bot = () => world['players'].get('b')!.move.position;
    let highest = 0;
    let since = 0;
    let at: Vec3 = bot();
    for (let i = 0; i < 170 * 30; i++) {
      world.advance(1 / 30);
      const now = bot();
      highest = Math.max(highest, now.y);
      if (Math.hypot(now.x - at.x, now.z - at.z) > 1) [at, since] = [now, i];
      expect(i - since, `still at ${JSON.stringify(now)}`).toBeLessThan(5 * 30);
    }
    expect(highest).toBeGreaterThanOrEqual(top);
  });

  it.each(ROOM.mapIds)('fights and plays by the rules in %s', (id) => {
    const world = new World(findMap(id)!, 'gun');
    for (let i = 0; i < ROOM.maxPlayers; i++) world.addBot(`${i}`, 'Bot', LOOK, 'normal');
    for (let i = 0; i < 60 * 30; i++) world.advance(1 / 30);
    const { scores } = world.match();
    expect(scores.filter(({ points }) => points > 0).length).toBeGreaterThan(4);
    expect(scores.reduce((sum, { knockouts }) => sum + knockouts, 0)).toBeGreaterThan(8);
  });

  /** A bot at the origin with somebody 8 m in front of it, who doesn't move. */
  const meet = (solids: GameMap['solids'], level: BotLevel = 'normal') => {
    const map: GameMap = {
      id: 'test',
      name: 'Test',
      solids: [box(0, -1, 0, 60, 1, 60), ...solids],
      spawns: [{ position: { x: 0, y: 0, z: 0 }, yaw: 0 }, { position: { x: 0, y: 0, z: -8 }, yaw: 0 }],
    };
    const world = new World(map);
    world.addPlayer('bot', 'Bot', LOOK);
    world.addPlayer('b', 'Idle', LOOK);
    // Next to the wall, on both sides of where the bot starts, and one point where it can hide.
    const paths = new PathFinder('test', { points: [[0, 0, 0], [3, 0, 2]], links: [[0, 1]] });
    world['players'].get('bot')!.bot = new Bot(map, paths, level);
    return world;
  };

  it('throws at whoever it sees, but not at once and not always well', () => {
    const world = meet([]);
    const see = () => world.snapshotFor('bot', 0)!;
    for (let i = 0; i < 15; i++) world.advance(1 / 30);
    expect(see().carried).toBe(SNOWBALL.carried);
    let throws = 0;
    for (let i = 0; i < 30 * 30; i++) {
      const before = see().carried;
      world.advance(1 / 30);
      if (see().carried < before) throws++;
    }
    const { knockouts } = world.match().scores[0]!;
    expect(knockouts).toBeGreaterThan(1);
    expect(throws).toBeGreaterThan(knockouts * SNOWBALL.hitsToKnockOut);
  });

  it('is better at higher levels', () => {
    const knockouts = ROOM.botLevels.map((level) => {
      const world = meet([], level);
      for (let i = 0; i < 90 * 30; i++) world.advance(1 / 30);
      return world.match().scores[0]!.knockouts;
    });
    const [easy, normal, hard] = knockouts as [number, number, number];
    expect(easy).toBeGreaterThan(0);
    expect(normal).toBeGreaterThan(easy);
    expect(hard).toBeGreaterThan(normal);
  });

  it('does not see through walls', () => {
    const world = meet([box(0, 0, -4, 60, 5, 0.3)]);
    for (let i = 0; i < 10 * 30; i++) world.advance(1 / 30);
    expect(world.snapshotFor('bot', 0)!.carried).toBe(SNOWBALL.carried);
  });

  it('sits down behind a low wall while it makes snowballs', () => {
    const world = meet([box(3, 0, 1.2, 3, 1.35, 0.7)]);
    let hidden = false;
    for (let i = 0; i < 20 * 30 && !hidden; i++) {
      world.advance(1 / 30);
      const { self, reloading } = world.snapshotFor('bot', 0)!;
      hidden = reloading && self.crouching && self.position.z > 1.2;
    }
    expect(hidden).toBe(true);
  });
});

describe('botsFor', () => {
  const people = (...coats: number[]) => coats.map((coat) => ({ ...LOOK, coat }));
  const coats = (wanted: number, ...worn: number[]) => botsFor(wanted, people(...worn)).map(({ character }) => character.coat);

  it('leaves the places and coats to people', () => {
    expect(coats(2, 0)).toEqual([7, 6]);
    // Only the bot whose coat is taken changes.
    expect(coats(2, 0, 7)).toEqual([1, 6]);
    expect(coats(7, 0, 7, 3)).toHaveLength(5);
    expect(new Set([...coats(7, 0, 7, 3), 0, 7, 3]).size).toBe(8);
    expect(coats(7, 0, 1, 2, 3, 4, 5, 6, 7)).toEqual([]);
  });
});

it('has paths on every map', () => {
  for (const { id } of MAPS) expect(new PathFinder(id).points.length).toBeGreaterThan(50);
});
