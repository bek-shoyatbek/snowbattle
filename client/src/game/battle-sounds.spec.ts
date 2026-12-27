import {
  SNOWBALL_KINDS,
  STEP_SECONDS,
  findMap,
  stepMovement,
  throwSnowball,
  type GameMap,
  type MoveState,
  type ServerEvents,
} from '@snowbattle/shared';
import { describe, expect, it, vi } from 'vitest';
import { BattleSounds } from './battle-sounds';
import type { Play } from './speaker';
import { Walker } from './walker';

const forest = findMap('forest')!;
const house = findMap('house')!;
const still = { x: 0, y: 0, z: 0 };
const at = (x: number, y: number, z: number): MoveState => ({
  position: { x, y, z },
  velocity: still,
  grounded: true,
  crouching: false,
});

/** Runs towards -z and returns what is heard. */
function run(map: GameMap, state: MoveState, seconds: number, jumpAt = -1): string[] {
  const walker = new Walker(map);
  walker.move(state.position);
  const heard: string[] = [];
  for (let i = 0; i < seconds / STEP_SECONDS; i++) {
    state = stepMovement(map, state, { forward: 1, right: 0, yaw: 0, jump: i === jumpAt, crouch: false, sprint: false });
    const footfall = walker.move(state.position);
    if (footfall) heard.push(`${footfall.kind} ${footfall.surface}`);
  }
  return heard;
}

describe('Walker', () => {
  it('steps about three times a second, on what is underfoot', () => {
    expect(run(forest, at(0, 0, 24), 1)).toEqual(['step snow', 'step snow']);
    expect(run(house, at(-2.2, 3.25, 3), 0.4)).toEqual(['step wood']);
    expect(run(house, at(-8, 6.5, 6), 0.4)).toEqual(['step snow']);
  });

  it('hears one jump and one landing', () => {
    const heard = run(forest, at(0, 0, 24), 0.8, 2);
    expect(heard).toEqual(['jump snow', 'land snow']);
  });

  it('keeps stepping on stairs without jumps or landings', () => {
    const heard = run(house, at(-10.05, 0, 3), 1);
    expect(heard).toEqual(['step wood', 'step wood']);
  });

  it('stays silent when a player comes back somewhere else', () => {
    const walker = new Walker(forest);
    walker.move({ x: 0, y: 0, z: 24 });
    expect(walker.move({ x: 0, y: 0, z: -24 })).toBeUndefined();
  });
});

const snapshot = (change: Partial<ServerEvents['snapshot']> = {}): ServerEvents['snapshot'] => ({
  time: 0,
  lastSeq: 0,
  self: at(0, 0, 24),
  yaw: 0,
  carried: 5,
  reloading: false,
  hits: 0,
  upgradeHits: 0,
  burning: false,
  knockouts: 0,
  backIn: 0,
  others: [{ id: 'other', position: { x: 4, y: 0, z: 24 }, yaw: 0, pitch: 0, crouching: false, burning: false }],
  snowballs: [],
  splats: [],
  ...change,
});

/** What is heard at each snapshot after the first. A `*` means it has a direction. */
function hear(...snapshots: ServerEvents['snapshot'][]): string[][] {
  const play = vi.fn<Play>(() => () => {});
  const sounds = new BattleSounds(forest, play);
  sounds.receive(snapshot());
  expect(play).not.toHaveBeenCalled();
  return snapshots.map((next) => {
    play.mockClear();
    sounds.receive(next);
    return play.mock.calls.map(([name, options]) => name + (options?.at ? '*' : ''));
  });
}

describe('BattleSounds', () => {
  it('hears a throw once, and where someone else threw', () => {
    const own = throwSnowball(at(0, 0, 24), 0, 0.3);
    const theirs = throwSnowball(at(4, 0, 24), 1, 0);
    const later = { ...own, velocity: { ...own.velocity, y: own.velocity.y - 0.3 } };
    expect(hear(snapshot({ snowballs: [{ ...own, level: 0 }] }), snapshot({ snowballs: [{ ...later, level: 0 }, { ...theirs, level: 0 }] }))).toEqual([
      ['throw'],
      ['throw*'],
    ]);
  });

  it('tells hits from misses', () => {
    const onOther = { x: 3.6, y: 1, z: 24, level: 0 };
    const onSelf = { x: 0.4, y: 1, z: 24, level: 0 };
    expect(hear(snapshot({ splats: [{ x: 9, y: 0.1, z: 9, level: 0 }] }))).toEqual([['splat*']]);
    expect(hear(snapshot({ splats: [onOther] }))).toEqual([['hit*']]);
    expect(hear(snapshot({ splats: [onSelf], hits: 1 }))).toEqual([['hit*']]);
  });

  it('hears knockouts and players coming back', () => {
    const splats = [{ x: 3.6, y: 1, z: 24, level: 0 }];
    expect(hear(snapshot({ splats, others: [], knockouts: 1 }), snapshot({ knockouts: 1 }))).toEqual([
      ['knockout*', 'score'],
      ['respawn*'],
    ]);
    const out = snapshot({ splats: [{ x: 0.4, y: 1, z: 24, level: 0 }], hits: 3, backIn: 3 });
    expect(hear(out, snapshot())).toEqual([['knockout'], ['respawn']]);
  });

  it('hears fire, bombs and who they knock out, but not players who leave', () => {
    const level = (id: string) => SNOWBALL_KINDS.findIndex((kind) => kind.id === id);
    const [other] = snapshot().others;
    const burning = snapshot({ others: [{ ...other!, burning: true }] });
    expect(hear(burning, snapshot({ others: [] }))).toEqual([[], ['knockout*']]);
    expect(hear(snapshot({ others: [] }))).toEqual([[]]);

    const fire = snapshot({ splats: [{ x: 3.6, y: 1, z: 24, level: level('fire') }] });
    expect(hear(fire)).toEqual([['fire*', 'hit*']]);
    // Next to the other player, without touching them.
    const bomb = snapshot({ splats: [{ x: 6, y: 0.1, z: 24, level: level('bomb') }], others: [] });
    expect(hear(bomb)).toEqual([['boom*', 'splat*', 'knockout*']]);
  });

  it('hears an upgrade, but not losing one', () => {
    const better = snapshot({ upgradeHits: SNOWBALL_KINDS[1]!.fromHits });
    expect(hear(better, better, snapshot())).toEqual([['upgrade'], [], []]);
  });

  it('stops making snowballs when knocked out', () => {
    const stop = vi.fn();
    const sounds = new BattleSounds(forest, () => stop);
    sounds.receive(snapshot());
    sounds.receive(snapshot({ reloading: true }));
    sounds.receive(snapshot({ reloading: true }));
    expect(stop).not.toHaveBeenCalled();
    sounds.receive(snapshot({ reloading: true, hits: 3, backIn: 3 }));
    expect(stop).toHaveBeenCalled();
  });
});
