import type { Box, Vec3 } from './map.js';
import type { MoveState } from './movement.js';
import { PLAYER } from './player.js';

/** The rules of the fight. Units are metres and seconds. */
export const SNOWBALL = {
  radius: 0.1,
  speed: 24,
  gravity: 10,
  /** How many a player can hold. */
  carried: 5,
  /** Making a full new set takes this long. */
  reloadSeconds: 2,
  /** Shortest time between two throws. */
  throwSeconds: 0.25,
  hitsToKnockOut: 3,
  /** A knocked out player comes back after this long. */
  knockOutSeconds: 3,
  /** Time between two hearts lost to fire. */
  burnSeconds: 1,
} as const;

interface SnowballKind {
  id: 'snowball' | 'rock' | 'fire' | 'bomb';
  /** Hits a player needs in gun mode to throw this kind. */
  fromHits: number;
  /** Hearts a hit takes at once. */
  hearts: number;
  /** Hearts lost afterwards, one every `burnSeconds`. */
  burns: number;
  /** Hits everyone this many metres around, unless a wall is between. 0 hits only who it touches. */
  blast: number;
}

/** What gun mode upgrades to, in order. Simple mode only uses the first. A `level` is a place in this list. */
export const SNOWBALL_KINDS: readonly SnowballKind[] = [
  { id: 'snowball', fromHits: 0, hearts: 1, burns: 0, blast: 0 },
  { id: 'rock', fromHits: 3, hearts: 2, burns: 0, blast: 0 },
  { id: 'fire', fromHits: 6, hearts: 1, burns: 2, blast: 0 },
  { id: 'bomb', fromHits: 10, hearts: 2, burns: 0, blast: 3 },
];

/** The best kind a player with this many upgrade hits can throw. */
export function levelFor(upgradeHits: number): number {
  return SNOWBALL_KINDS.findLastIndex(({ fromHits }) => upgradeHits >= fromHits);
}

export interface Snowball {
  position: Vec3;
  velocity: Vec3;
}

/** The hand, seen from the eyes. It stays inside the body, so never in a wall. */
const HAND_BELOW = 0.2;
const HAND_RIGHT = 0.2;

/** A snowball that has just left the hand of a player whose feet are at `feet`. */
export function throwSnowball(
  { position: feet, crouching }: Pick<MoveState, 'position' | 'crouching'>,
  yaw: number,
  pitch: number,
): Snowball {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const level = SNOWBALL.speed * Math.cos(pitch);
  return {
    position: {
      x: feet.x + HAND_RIGHT * cos,
      y: feet.y + (crouching ? PLAYER.crouchEyeHeight : PLAYER.eyeHeight) - HAND_BELOW,
      z: feet.z - HAND_RIGHT * sin,
    },
    velocity: { x: -sin * level, y: SNOWBALL.speed * Math.sin(pitch), z: -cos * level },
  };
}

/**
 * Where a snowball is `seconds` later. If it runs into one of `boxes` it stops
 * there and `hit` is that box. The path is checked as one straight line, so keep
 * `seconds` short.
 */
export function flySnowball(
  { position: from, velocity }: Snowball,
  seconds: number,
  boxes: readonly Box[],
): Snowball & { hit?: Box } {
  const to = {
    x: from.x + velocity.x * seconds,
    y: from.y + velocity.y * seconds - (SNOWBALL.gravity * seconds ** 2) / 2,
    z: from.z + velocity.z * seconds,
  };
  let hit: Box | undefined;
  let share = 1;
  for (const box of boxes) {
    const reached = shareBefore(box, from, to);
    if (reached < share) {
      share = reached;
      hit = box;
    }
  }
  return {
    position: {
      x: from.x + (to.x - from.x) * share,
      y: from.y + (to.y - from.y) * share,
      z: from.z + (to.z - from.z) * share,
    },
    velocity: { ...velocity, y: velocity.y - SNOWBALL.gravity * seconds },
    hit,
  };
}

/** Whether none of `boxes` is between two points. */
export function isClear(from: Vec3, to: Vec3, boxes: readonly Box[]): boolean {
  return boxes.every((box) => shareBefore(box, from, to, 0) === Infinity);
}

/** How much of the way a ball covers before it touches `box`: 0 to 1, or Infinity. */
function shareBefore(box: Box, from: Vec3, to: Vec3, radius: number = SNOWBALL.radius): number {
  let enter = 0;
  let leave = 1;
  for (const axis of ['x', 'y', 'z'] as const) {
    const min = box.min[axis] - radius;
    const max = box.max[axis] + radius;
    const start = from[axis];
    const distance = to[axis] - start;
    if (distance === 0) {
      if (start <= min || start >= max) return Infinity;
      continue;
    }
    const a = (min - start) / distance;
    const b = (max - start) / distance;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave ? enter : Infinity;
}
