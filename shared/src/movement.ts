import type { Box, GameMap, Vec3 } from './map.js';
import { PLAYER } from './player.js';

/**
 * Player movement. The server runs this to decide where everyone is, and the
 * client runs the same code to move its own player without waiting for the
 * server. Both must advance in steps of exactly `STEP_SECONDS`.
 */
export const STEP_SECONDS = 1 / 60;

const GRAVITY = 18;
const MAX_FALL_SPEED = 40;
const GROUND_ACCELERATION = 60;
const AIR_ACCELERATION = 15;

/** Contacts closer than this count as touching, not overlapping. */
const EPSILON = 1e-5;

/** What the player holds down during one step. */
export interface MoveInput {
  /** 1 forwards, -1 backwards, 0 neither. */
  forward: number;
  /** 1 right, -1 left, 0 neither. */
  right: number;
  jump: boolean;
  /** Facing, in radians. See `Spawn.yaw`. */
  yaw: number;
}

export interface MoveState {
  /** Centre of the player's feet. */
  position: Vec3;
  velocity: Vec3;
  grounded: boolean;
}

type Axis = keyof Vec3;

/** Returns the state one step later. Does not change `state`. */
export function stepMovement(map: GameMap, state: MoveState, input: MoveInput): MoveState {
  const position = { ...state.position };
  const velocity = { ...state.velocity };

  accelerate(velocity, input, state.grounded);
  const jumped = state.grounded && input.jump;
  if (jumped) velocity.y = PLAYER.jumpSpeed;
  velocity.y = Math.max(velocity.y - GRAVITY * STEP_SECONDS, -MAX_FALL_SPEED);

  const solids = nearbySolids(map, position, velocity);
  const walking = state.grounded && !jumped;
  moveSideways(solids, position, velocity, walking);

  const fall = velocity.y * STEP_SECONDS;
  const moved = slide(solids, position, 'y', fall);
  let grounded = moved !== fall && fall < 0;
  if (moved !== fall) velocity.y = 0;

  if (walking && !grounded) {
    // Stay on the stairs when walking down instead of falling off each step.
    const y = position.y;
    if (slide(solids, position, 'y', -PLAYER.stepHeight) !== -PLAYER.stepHeight) {
      velocity.y = 0;
      grounded = true;
    } else {
      position.y = y;
    }
  }

  return { position, velocity, grounded };
}

function accelerate(velocity: Vec3, input: MoveInput, grounded: boolean): void {
  const sin = Math.sin(input.yaw);
  const cos = Math.cos(input.yaw);
  let x = input.right * cos - input.forward * sin;
  let z = -input.right * sin - input.forward * cos;
  const length = Math.hypot(x, z);
  if (length > 1) {
    x /= length;
    z /= length;
  }

  const changeX = x * PLAYER.runSpeed - velocity.x;
  const changeZ = z * PLAYER.runSpeed - velocity.z;
  const change = Math.hypot(changeX, changeZ);
  if (change === 0) return;
  const limit = (grounded ? GROUND_ACCELERATION : AIR_ACCELERATION) * STEP_SECONDS;
  const share = Math.min(1, limit / change);
  velocity.x += changeX * share;
  velocity.z += changeZ * share;
}

/** Moves along x and z, walking up small ledges when `canStep` is true. */
function moveSideways(
  solids: readonly Box[],
  position: Vec3,
  velocity: Vec3,
  canStep: boolean,
): void {
  const x = velocity.x * STEP_SECONDS;
  const z = velocity.z * STEP_SECONDS;
  const start = { ...position };
  let movedX = slide(solids, position, 'x', x);
  let movedZ = slide(solids, position, 'z', z);

  if (canStep && (movedX !== x || movedZ !== z)) {
    // Something is in the way. Try the same move from one step higher.
    const raised = { ...start };
    slide(solids, raised, 'y', PLAYER.stepHeight);
    const raisedX = slide(solids, raised, 'x', x);
    const raisedZ = slide(solids, raised, 'z', z);
    slide(solids, raised, 'y', start.y - raised.y);
    if (Math.hypot(raisedX, raisedZ) > Math.hypot(movedX, movedZ) + EPSILON) {
      Object.assign(position, raised);
      movedX = raisedX;
      movedZ = raisedZ;
    }
  }

  if (movedX !== x) velocity.x = 0;
  if (movedZ !== z) velocity.z = 0;
}

/**
 * Moves `position` along one axis until something solid is in the way.
 * Returns the distance moved, which is exactly `distance` if nothing was hit.
 */
function slide(solids: readonly Box[], position: Vec3, axis: Axis, distance: number): number {
  if (distance === 0) return 0;
  const body = bodyAt(position);
  let allowed = distance;

  for (const solid of solids) {
    if (!overlapsOnOtherAxes(body, solid, axis)) continue;
    if (distance > 0) {
      const gap = solid.min[axis] - body.max[axis];
      if (gap >= -EPSILON) allowed = Math.min(allowed, Math.max(gap, 0));
    } else {
      const gap = solid.max[axis] - body.min[axis];
      if (gap <= EPSILON) allowed = Math.max(allowed, Math.min(gap, 0));
    }
  }

  position[axis] += allowed;
  return allowed;
}

/** The space a player takes up when their feet are at this position. */
export function bodyAt({ x, y, z }: Vec3): Box {
  const half = PLAYER.width / 2;
  return {
    min: { x: x - half, y, z: z - half },
    max: { x: x + half, y: y + PLAYER.height, z: z + half },
  };
}

function overlapsOnOtherAxes(a: Box, b: Box, axis: Axis): boolean {
  return (
    (axis === 'x' || overlaps(a, b, 'x')) &&
    (axis === 'y' || overlaps(a, b, 'y')) &&
    (axis === 'z' || overlaps(a, b, 'z'))
  );
}

function overlaps(a: Box, b: Box, axis: Axis, margin = -EPSILON): boolean {
  return a.min[axis] < b.max[axis] + margin && a.max[axis] > b.min[axis] - margin;
}

/** The solids the player could touch during this step. */
function nearbySolids(map: GameMap, position: Vec3, velocity: Vec3): Box[] {
  const body = bodyAt(position);
  const speed = Math.max(Math.abs(velocity.x), Math.abs(velocity.y), Math.abs(velocity.z));
  const reach = speed * STEP_SECONDS + 2 * PLAYER.stepHeight;
  return map.solids.filter(
    (solid) =>
      overlaps(body, solid, 'x', reach) &&
      overlaps(body, solid, 'y', reach) &&
      overlaps(body, solid, 'z', reach),
  );
}
