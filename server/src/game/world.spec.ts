import { MATCH, PLAYER, ROOM, SNOWBALL, SNOWBALL_KINDS, STEP_SECONDS, box, type GameMap, type InputStep, type Mode } from '@snowbattle/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { World } from './world.js';

const MAP: GameMap = {
  id: 'test',
  name: 'Test',
  solids: [box(0, -1, 0, 200, 1, 200)],
  spawns: [
    { position: { x: 0, y: 0, z: 0 }, yaw: 0 },
    { position: { x: 20, y: 0, z: 0 }, yaw: 0 },
  ],
};

function forward(from: number, count: number): InputStep[] {
  return Array.from({ length: count }, (_, i) => ({
    seq: from + i,
    forward: 1,
    right: 0,
    jump: false,
    yaw: 0,
    pitch: 0,
    throwing: false,
    reload: false,
  }));
}

describe('World', () => {
  let world: World;
  const self = () => world.snapshotFor('a', 0)!;

  beforeEach(() => {
    world = new World(MAP);
    world.addPlayer('a');
  });

  it('moves a player by the steps they send and reports the last one used', () => {
    world.receive('a', forward(1, 6));
    world.advance(0.101);
    expect(self().lastSeq).toBe(6);
    expect(self().self.position.z).toBeLessThan(0);
  });

  it('ignores steps it has already seen', () => {
    world.receive('a', forward(1, 6));
    world.receive('a', forward(1, 6));
    world.advance(0.3);
    const { z } = self().self.position;
    world.receive('a', forward(1, 6));
    world.advance(0.1);
    expect(self().self.position.z).toBe(z);
  });

  it('does not let a player go faster by sending more steps', () => {
    let seq = 1;
    for (let i = 0; i < 60; i++) {
      world.receive('a', forward(seq, 10));
      seq += 10;
      world.advance(1 / 30);
    }
    expect(-self().self.position.z).toBeLessThanOrEqual(PLAYER.runSpeed * 2 + 0.01);
  });

  it('lands a player who stops sending input in mid-air', () => {
    world.receive('a', forward(1, 6).map((step) => ({ ...step, jump: true })));
    world.advance(0.101);
    expect(self().self.position.y).toBeGreaterThan(0.1);
    for (let i = 0; i < 60; i++) world.advance(1 / 30);
    expect(self().self.position.y).toBeCloseTo(0);
  });

  it('shows players to each other, at different spawns', () => {
    world.addPlayer('b');
    expect(self().others).toMatchObject([{ id: 'b', position: { x: 20 } }]);
    world.removePlayer('b');
    expect(self().others).toEqual([]);
  });

  it('puts a player who falls out of the map back on a spawn', () => {
    const [spawn] = MAP.spawns;
    world = new World({ ...MAP, solids: [], spawns: [spawn!] });
    world.addPlayer('a');
    let lowest = 0;
    for (let i = 0; i < 120; i++) {
      world.advance(1 / 30);
      lowest = Math.min(lowest, self().self.position.y);
    }
    expect(lowest).toBeGreaterThan(-45);
    expect(lowest).toBeLessThan(-10);
  });
});

describe('World snowballs', () => {
  const STILL = { forward: 0, right: 0, jump: false, yaw: 0, pitch: 0, throwing: false, reload: false };
  let world: World;
  let seq: number;
  const see = (id: string) => world.snapshotFor(id, 0)!;

  /** Player a stands at the origin, 6 m from b and looking at them. */
  const beforeMatch = (mode: Mode = 'simple', solids = MAP.solids) => {
    const spawns = [
      { position: { x: 0, y: 0, z: 0 }, yaw: 0 },
      { position: { x: 0, y: 0, z: -6 }, yaw: 0 },
      { position: { x: 1.5, y: 0, z: -6 }, yaw: 0 },
    ];
    world = new World({ ...MAP, solids, spawns }, mode);
    world.addPlayer('a');
    world.addPlayer('b');
    seq = 0;
  };
  beforeEach(() => beforeMatch());

  /** Lets player a do the same thing for a while. Returns how many snowballs landed. */
  function play(seconds: number, input: Partial<InputStep>): number {
    let splats = 0;
    for (let i = 0; i < Math.round(seconds / STEP_SECONDS); i++) {
      world.receive('a', [{ ...STILL, ...input, seq: ++seq }]);
      world.advance(STEP_SECONDS);
      splats += see('a').splats.length;
    }
    return splats;
  }

  it('shows a thrown snowball to everyone and counts the hit', () => {
    play(0.05, { throwing: true });
    expect(see('a')).toMatchObject({ carried: SNOWBALL.carried - 1, hits: 0 });
    expect(see('b').snowballs).toHaveLength(1);
    expect(play(1, {})).toBe(1);
    expect(see('b')).toMatchObject({ hits: 1, snowballs: [], backIn: 0 });
    expect(see('a')).toMatchObject({ hits: 0, knockouts: 0 });
  });

  it('stops at walls', () => {
    world = new World({ ...world.map, solids: [...MAP.solids, box(0, 0, -3, 4, 4, 0.1)] });
    world.addPlayer('a');
    world.addPlayer('b');
    play(0.05, { throwing: true });
    expect(play(1, {})).toBe(1);
    expect(see('b').hits).toBe(0);
  });

  it('gives five snowballs, then makes the player wait for new ones', () => {
    const away = { throwing: true, yaw: Math.PI };
    play(SNOWBALL.throwSeconds * SNOWBALL.carried, away);
    expect(see('a')).toMatchObject({ carried: 0, reloading: true });
    play(SNOWBALL.reloadSeconds / 2, away);
    expect(see('a').carried).toBe(0);
    play(SNOWBALL.reloadSeconds / 2 + 0.1, { yaw: Math.PI });
    expect(see('a')).toMatchObject({ carried: SNOWBALL.carried, reloading: false });
  });

  it('reloads early when asked, but not with a full set', () => {
    play(0.1, { reload: true });
    expect(see('a').reloading).toBe(false);
    play(0.05, { throwing: true });
    play(0.05, { reload: true });
    expect(see('a').reloading).toBe(true);
    play(SNOWBALL.reloadSeconds, {});
    expect(see('a').carried).toBe(SNOWBALL.carried);
  });

  it('knocks a player out and brings them back unhurt', () => {
    play(1.2, { throwing: true });
    expect(see('b').hits).toBe(SNOWBALL.hitsToKnockOut);
    expect(see('b').backIn).toBeGreaterThan(0);
    expect(see('a')).toMatchObject({ knockouts: 1, others: [] });

    world.receive('b', [{ ...STILL, seq: 9, forward: 1, throwing: true }]);
    play(0.1, {});
    expect(see('b')).toMatchObject({ lastSeq: 9, carried: SNOWBALL.carried });

    play(SNOWBALL.knockOutSeconds, {});
    expect(see('b')).toMatchObject({ hits: 0, backIn: 0 });
    expect(see('a').others).toHaveLength(1);
  });

  it('lets players change how they look, but never into the coat of someone else', () => {
    const looks = () => Object.fromEntries(world.match().scores.map(({ id, character }) => [id, character]));
    const wish = { coat: 5, hatColor: 2, hat: 3, skin: 4 };
    world.dress('a', wish);
    world.dress('b', wish);
    expect(looks()).toEqual({ a: wish, b: { ...wish, coat: 6 } });
    // Their own coat is not in the way.
    world.dress('a', { ...wish, hat: 0 });
    expect(looks().a).toEqual({ ...wish, hat: 0 });

    for (let i = 2; i < ROOM.maxPlayers; i++) {
      world.addPlayer(`${i}`);
      world.dress(`${i}`, wish);
    }
    expect(new Set(Object.values(looks()).map(({ coat }) => coat)).size).toBe(ROOM.maxPlayers);
  });

  it('gives points for hits and more for a knockout, best player first', () => {
    expect(world.match().scores.map(({ name }) => name)).toEqual(['Player 1', 'Player 2']);
    world.removePlayer('a');
    world.addPlayer('a');
    expect(world.match().scores.map(({ id, name }) => id + name)).toEqual(['bPlayer 2', 'aPlayer 1']);

    beforeMatch();
    play(1.2, { throwing: true });
    expect(world.match().scores).toMatchObject([
      { id: 'a', points: 3 * MATCH.hitPoints + MATCH.knockOutPoints, knockouts: 1 },
      { id: 'b', points: 0 },
    ]);
  });

  it('ends the match, then starts a new one from zero', () => {
    play(0.05, { throwing: true });
    play(1, {});
    world.advance(MATCH.seconds);
    expect(world.match()).toMatchObject({ over: true, secondsLeft: MATCH.breakSeconds });

    play(0.05, { throwing: true });
    expect(play(1, {})).toBe(1);
    expect(see('b').hits).toBe(1);
    expect(world.match().scores[0]).toMatchObject({ id: 'a', points: MATCH.hitPoints });

    world.advance(MATCH.breakSeconds);
    expect(world.match()).toMatchObject({ over: false, secondsLeft: MATCH.seconds });
    expect(world.match().scores.map(({ points }) => points)).toEqual([0, 0]);
    expect(see('b').hits).toBe(0);
  });

  it('starts a fresh match when the first player joins', () => {
    world.advance(60);
    world.removePlayer('a');
    world.removePlayer('b');
    world.addPlayer('c');
    expect(world.match().secondsLeft).toBe(MATCH.seconds);
  });

  it('survives the thrower leaving while the snowball is in the air', () => {
    play(0.05, { throwing: true });
    world.removePlayer('a');
    for (let i = 0; i < 60; i++) world.advance(STEP_SECONDS);
    expect(see('b').hits).toBe(1);
  });

  describe('in gun mode', () => {
    /** Starts over with player a about to throw this kind. */
    const startWith = (kind: string, solids = MAP.solids) => {
      beforeMatch('gun', solids);
      const { fromHits } = SNOWBALL_KINDS.find(({ id }) => id === kind)!;
      world['players'].get('a')!.upgradeHits = fromHits;
    };
    /** One snowball from player a. It lands well before a burning player loses the next heart. */
    const throwOne = () => {
      play(0.05, { throwing: true });
      const { level } = see('b').snowballs[0]!;
      play(0.5, {});
      return SNOWBALL_KINDS[level]!.id;
    };

    it('upgrades after enough hits, and never in simple mode', () => {
      throwOne();
      expect(see('a').upgradeHits).toBe(0);

      startWith('snowball');
      const hitsToRock = SNOWBALL_KINDS[1]!.fromHits;
      world['players'].get('a')!.upgradeHits = hitsToRock - 1;
      expect(throwOne()).toBe('snowball');
      expect(see('a').upgradeHits).toBe(hitsToRock);
      expect(throwOne()).toBe('rock');
      // One heart for the snow and two for the rock.
      expect(see('b').hits).toBe(3);
    });

    it('burns whoever is hit by fire until they are out, with the points for the thrower', () => {
      startWith('fire');
      expect(throwOne()).toBe('fire');
      expect(see('b')).toMatchObject({ hits: 1, burning: true });
      expect(see('a').others).toMatchObject([{ burning: true }]);
      play(SNOWBALL.burnSeconds, {});
      expect(see('b')).toMatchObject({ hits: 2, burning: true, backIn: 0 });
      play(SNOWBALL.burnSeconds, {});
      expect(see('b')).toMatchObject({ hits: 3, burning: false });
      expect(world.match().scores[0]).toMatchObject({
        id: 'a',
        points: MATCH.hitPoints + MATCH.knockOutPoints,
        knockouts: 1,
      });
      play(SNOWBALL.knockOutSeconds + SNOWBALL.burnSeconds, {});
      expect(see('b')).toMatchObject({ hits: 0, burning: false });
    });

    it('hits everyone near a bomb, except the thrower and those behind a wall', () => {
      startWith('bomb');
      world.addPlayer('c');
      expect(throwOne()).toBe('bomb');
      expect([see('a').hits, see('b').hits, see('c').hits]).toEqual([0, 2, 2]);

      startWith('bomb', [...MAP.solids, box(0.75, 0, -6, 0.1, 4, 4)]);
      world.addPlayer('c');
      throwOne();
      expect([see('a').hits, see('b').hits, see('c').hits]).toEqual([0, 2, 0]);
    });

    it('takes one upgrade for a knockout and all of them for a new match', () => {
      startWith('fire');
      for (let i = 1; i < 1.2 / STEP_SECONDS; i++) {
        world.receive('b', [{ ...STILL, seq: i, yaw: Math.PI, throwing: true }]);
        world.advance(STEP_SECONDS);
      }
      expect(see('a')).toMatchObject({ hits: 3, upgradeHits: SNOWBALL_KINDS[1]!.fromHits });

      world.advance(MATCH.seconds);
      world.advance(MATCH.breakSeconds);
      expect(see('a').upgradeHits).toBe(0);
    });
  });
});
