import {
  PLAYER,
  STEP_SECONDS,
  findMap,
  stepMovement,
  type InputStep,
  type MoveState,
  type Vec3,
} from '@snowbattle/shared';
import { describe, expect, it } from 'vitest';
import { LocalPlayer } from './local-player';

const practice = findMap('practice')!;
const FORWARD = { forward: 1, right: 0, jump: false, crouch: false, sprint: false, yaw: 0, pitch: 0, throwing: false, reload: false };
/** In front of the stairs of the practice map. */
const START: MoveState = {
  position: { x: -6, y: 0, z: 3 },
  velocity: { x: 0, y: 0, z: 0 },
  grounded: true,
  crouching: false,
};

const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** A server that answers `delay` steps late. */
class SlowServer {
  private readonly inFlight: InputStep[] = [];
  private lastSeq = 0;

  constructor(
    public state: MoveState,
    private readonly delay: number,
  ) {}

  answer(steps: InputStep[]) {
    this.inFlight.push(...steps);
    while (this.inFlight.length > this.delay) {
      const step = this.inFlight.shift()!;
      this.state = stepMovement(practice, this.state, step);
      this.lastSeq = step.seq;
    }
    return { lastSeq: this.lastSeq, self: this.state };
  }
}

describe('LocalPlayer', () => {
  it('climbs stairs smoothly while the server answers late', () => {
    const player = new LocalPlayer(practice, { lastSeq: 0, self: START });
    const server = new SlowServer(START, 12);
    let previous = player.viewPosition;
    let biggestMove = 0;
    for (let i = 0; i < 80; i++) {
      player.correct(server.answer(player.advance(STEP_SECONDS, FORWARD)));
      const view = player.viewPosition;
      biggestMove = Math.max(biggestMove, distance(previous, view));
      previous = view;
    }
    expect(previous.y).toBeGreaterThan(2.3);
    // Running covers 0.09 m a step. A 0.25 m stair must not show as a jump.
    expect(biggestMove).toBeLessThan(0.17);
  });

  it('sits down and gets up smoothly, just like on a server that answers late', () => {
    const player = new LocalPlayer(practice, { lastSeq: 0, self: START });
    const server = new SlowServer(START, 12);
    const heights: number[] = [];
    for (let i = 0; i < 120; i++) {
      const input = { ...FORWARD, forward: -1, crouch: i < 60 };
      const before = player.position;
      player.correct(server.answer(player.advance(STEP_SECONDS, input)));
      expect(distance(before, player.position)).toBeLessThan(0.1);
      heights.push(player.eyeHeight);
    }
    expect(heights[59]).toBeCloseTo(PLAYER.crouchEyeHeight, 2);
    expect(heights[119]).toBeCloseTo(PLAYER.eyeHeight, 2);
    const moves = heights.slice(1).map((height, i) => Math.abs(height - heights[i]!));
    expect(Math.max(...moves)).toBeLessThan(0.15);
  });

  it('glides to the right place after a small correction', () => {
    const player = new LocalPlayer(practice, { lastSeq: 0, self: START });
    const self = { ...START, position: { ...START.position, x: -5 } };
    const before = player.viewPosition;
    player.correct({ lastSeq: 0, self });
    expect(distance(before, player.viewPosition)).toBeCloseTo(0);
    for (let i = 0; i < 60; i++) player.advance(STEP_SECONDS, { ...FORWARD, forward: 0 });
    expect(player.viewPosition.x).toBeCloseTo(-5);
  });

  it('jumps straight to a far away place', () => {
    const player = new LocalPlayer(practice, { lastSeq: 0, self: START });
    const self = { ...START, position: { x: 9, y: 0, z: 0 } };
    player.correct({ lastSeq: 0, self });
    expect(player.viewPosition).toMatchObject({ x: 9, y: 0, z: 0 });
  });
});
