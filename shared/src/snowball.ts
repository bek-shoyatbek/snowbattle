import type { Box, Vec3 } from './map.js';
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
} as const;

export interface Snowball {
  position: Vec3;
  velocity: Vec3;
}

/** The hand, seen from the feet. It stays inside the body, so never in a wall. */
const HAND_HEIGHT = PLAYER.eyeHeight - 0.2;
const HAND_RIGHT = 0.2;

/** A snowball that has just left the hand of a player standing at `feet`. */
export function throwSnowball(feet: Vec3, yaw: number, pitch: number): Snowball {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const level = SNOWBALL.speed * Math.cos(pitch);
  return {
    position: {
      x: feet.x + HAND_RIGHT * cos,
      y: feet.y + HAND_HEIGHT,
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

/** How much of the way a snowball covers before it touches `box`: 0 to 1, or Infinity. */
function shareBefore(box: Box, from: Vec3, to: Vec3): number {
  let enter = 0;
  let leave = 1;
  for (const axis of ['x', 'y', 'z'] as const) {
    const min = box.min[axis] - SNOWBALL.radius;
    const max = box.max[axis] + SNOWBALL.radius;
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
