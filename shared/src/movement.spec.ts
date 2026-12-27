import { describe, expect, it } from 'vitest';
import { box, type Box, type GameMap, type Vec3 } from './map.js';
import { stepMovement, type MoveInput, type MoveState } from './movement.js';
import { PLAYER } from './player.js';

const GROUND = box(0, -1, 0, 100, 1, 100);
const IDLE: MoveInput = { forward: 0, right: 0, jump: false, crouch: false, sprint: false, yaw: 0 };
const FORWARD: MoveInput = { ...IDLE, forward: 1 };

function mapOf(...solids: Box[]): GameMap {
  return { id: 'test', name: 'Test', solids: [GROUND, ...solids], spawns: [] };
}

function standing(position: Partial<Vec3> = {}): MoveState {
  return {
    position: { x: 0, y: 0, z: 0, ...position },
    velocity: { x: 0, y: 0, z: 0 },
    grounded: true,
    crouching: false,
  };
}

/** Runs for `seconds` and returns every state along the way. */
function run(map: GameMap, state: MoveState, input: MoveInput, seconds: number): MoveState[] {
  const states: MoveState[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    state = stepMovement(map, state, input);
    states.push(state);
  }
  return states;
}

/** `count` stairs climbing towards -z from z = -1. */
function stairs(count: number, rise: number, depth: number): Box[] {
  return Array.from({ length: count }, (_, i) =>
    box(0, 0, -1 - depth * (i + 0.5), 3, rise * (i + 1), depth),
  );
}

describe('stepMovement', () => {
  it('runs towards -z at yaw 0 and towards -x after turning left', () => {
    const ahead = run(mapOf(), standing(), FORWARD, 1).at(-1)!;
    expect(ahead.velocity.z).toBeCloseTo(-PLAYER.runSpeed);
    expect(ahead.position.x).toBeCloseTo(0);

    const left = run(mapOf(), standing(), { ...FORWARD, yaw: Math.PI / 2 }, 1).at(-1)!;
    expect(left.velocity.x).toBeCloseTo(-PLAYER.runSpeed);
    expect(left.position.z).toBeCloseTo(0);
  });

  it('is not faster diagonally', () => {
    const { velocity } = run(mapOf(), standing(), { ...FORWARD, right: 1 }, 1).at(-1)!;
    expect(Math.hypot(velocity.x, velocity.z)).toBeCloseTo(PLAYER.runSpeed);
  });

  it('stops at a wall and slides along it', () => {
    const map = mapOf(box(0, 0, -3, 40, 3, 1));
    const { position } = run(map, standing(), { ...FORWARD, right: 1 }, 2).at(-1)!;
    expect(position.z).toBeCloseTo(-2.5 + PLAYER.width / 2);
    expect(position.x).toBeGreaterThan(5);
  });

  it('jumps onto a 1 m crate but not a 1.4 m one', () => {
    const jumpForward = { ...FORWARD, jump: true };
    const low = run(mapOf(box(0, 0, -3, 3, 1, 3)), standing(), jumpForward, 0.7);
    expect(low.some((s) => s.grounded && Math.abs(s.position.y - 1) < 1e-6)).toBe(true);

    const high = run(mapOf(box(0, 0, -3, 3, 1.4, 3)), standing(), jumpForward, 3);
    expect(high.every((s) => s.position.z > -1.5)).toBe(true);
  });

  it('lands on the ground after a jump', () => {
    const up = run(mapOf(), standing(), { ...IDLE, jump: true }, 0.1).at(-1)!;
    expect(up.grounded).toBe(false);
    const { position, grounded } = run(mapOf(), up, IDLE, 1).at(-1)!;
    expect(grounded).toBe(true);
    expect(position.y).toBeCloseTo(0);
  });

  it('runs up and down stairs without leaving the ground or slowing down', () => {
    const map = mapOf(...stairs(8, 0.3, 0.3), box(0, 0, -6.4, 3, 2.4, 6));
    const up = run(map, standing(), FORWARD, 1);
    expect(up.every((s) => s.grounded)).toBe(true);
    expect(up.at(-1)!.position.y).toBeCloseTo(2.4);
    expect(up.at(-1)!.position.z).toBeLessThan(-5);

    const down = run(map, up.at(-1)!, { ...IDLE, forward: -1 }, 1.2);
    expect(down.every((s) => s.grounded)).toBe(true);
    expect(down.at(-1)!.position.y).toBeCloseTo(0);
  });

  it('does not walk up a ledge higher than a step', () => {
    const ledge = box(0, 0, -3, 3, PLAYER.stepHeight + 0.05, 3);
    const { position } = run(mapOf(ledge), standing(), FORWARD, 2).at(-1)!;
    expect(position.y).toBeCloseTo(0);
  });

  it('does not step up where there is no headroom', () => {
    const ledge = box(0, 0, -3, 3, 0.3, 3);
    const ceiling = box(0, 2, -3, 3, 1, 3);
    const { position } = run(mapOf(ledge, ceiling), standing(), FORWARD, 2).at(-1)!;
    expect(position.z).toBeCloseTo(-1.5 + PLAYER.width / 2);
  });

  it('bumps its head on a ceiling', () => {
    const map = mapOf(box(0, 2.2, 0, 5, 0.2, 5));
    const heights = run(map, standing(), { ...IDLE, jump: true }, 1).map((s) => s.position.y);
    expect(Math.max(...heights)).toBeCloseTo(2.2 - PLAYER.height);
  });

  it('runs faster forwards with sprint, but not backwards or sitting', () => {
    const speed = (input: Partial<MoveInput>) => {
      const { velocity } = run(mapOf(), standing(), { ...FORWARD, sprint: true, ...input }, 1).at(-1)!;
      return Math.hypot(velocity.x, velocity.z);
    };
    expect(speed({})).toBeCloseTo(PLAYER.sprintSpeed);
    expect(speed({ right: 1 })).toBeCloseTo(PLAYER.sprintSpeed);
    expect(speed({ forward: -1 })).toBeCloseTo(PLAYER.runSpeed);
    expect(speed({ forward: 0, right: 1 })).toBeCloseTo(PLAYER.runSpeed);
    expect(speed({ crouch: true })).toBeCloseTo(PLAYER.crouchSpeed);
  });

  it('fits under a low ceiling only while sitting, and stands up once there is room', () => {
    const map = mapOf(box(0, 1.5, -3, 3, 0.2, 3));
    const crouch = { ...FORWARD, crouch: true };
    expect(run(map, standing(), FORWARD, 2).at(-1)!.position.z).toBeCloseTo(-1.5 + PLAYER.width / 2);

    const under = run(map, standing(), crouch, 1).at(-1)!;
    expect(under.position.z).toBeLessThan(-1.5);
    const stuck = run(map, under, IDLE, 1).at(-1)!;
    expect(stuck).toMatchObject({ crouching: true, position: { y: 0 } });
    const out = run(map, stuck, FORWARD, 3).at(-1)!;
    expect(out.position.z).toBeLessThan(-5);
    expect(out.crouching).toBe(false);
  });

  it('does not jump higher by sitting down in the air', () => {
    const top = (crouch: boolean) =>
      Math.max(...run(mapOf(), standing(), { ...IDLE, jump: true, crouch }, 0.7).map((s) => s.position.y));
    expect(top(true)).toBeCloseTo(top(false));
  });

  it('does not fall through a thin floor at full speed', () => {
    const map = mapOf(box(0, 5, 0, 5, 0.05, 5));
    const state = { ...standing({ y: 60 }), velocity: { x: 0, y: -40, z: 0 }, grounded: false };
    expect(run(map, state, IDLE, 3).at(-1)!.position.y).toBeCloseTo(5.05);
  });
});
