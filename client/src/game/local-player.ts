import {
  PLAYER,
  STEP_SECONDS,
  stepMovement,
  type GameMap,
  type InputStep,
  type MoveState,
  type ServerEvents,
  type Vec3,
} from '@snowbattle/shared';

/** How quickly the view catches up after a stair, a correction or sitting down. */
const SMOOTHING_PER_SECOND = 14;
/** Corrections larger than this, such as a respawn, are shown at once. */
const MAX_SMOOTHED_METRES = 2;
/** The part of a snapshot that is about this player's movement. */
type Answer = Pick<ServerEvents['snapshot'], 'self' | 'lastSeq'>;

/** Steps to remember while the server is not answering. */
const MAX_PENDING = 120;

/**
 * The player on this screen. It moves right away, then corrects itself when the
 * server answers: it takes the server's position and replays the steps the
 * server has not used yet. Normally both agree and nothing visibly changes.
 */
export class LocalPlayer {
  private state: MoveState;
  private previous: Vec3;
  private pending: InputStep[] = [];
  private seq: number;
  private unusedSeconds = 0;
  /** Difference between where the player is drawn and where they are. */
  private offset: Vec3 = { x: 0, y: 0, z: 0 };
  /** How far to draw the eyes above the feet. */
  eyeHeight: number = PLAYER.eyeHeight;

  constructor(
    private readonly map: GameMap,
    snapshot: Answer,
  ) {
    this.state = snapshot.self;
    this.previous = snapshot.self.position;
    this.seq = snapshot.lastSeq;
  }

  /** Moves by `seconds` of real time and returns the steps to send. */
  advance(seconds: number, input: Omit<InputStep, 'seq'>): InputStep[] {
    const steps: InputStep[] = [];
    this.unusedSeconds += seconds;
    while (this.unusedSeconds >= STEP_SECONDS) {
      this.unusedSeconds -= STEP_SECONDS;
      const step = { ...input, seq: ++this.seq };
      steps.push(step);
      this.pending.push(step);

      const before = this.state;
      this.state = stepMovement(this.map, before, step);
      this.previous = before.position;
      if (before.grounded && this.state.grounded) {
        // Climb stairs smoothly instead of jumping up at each one.
        const climbed = this.state.position.y - before.position.y;
        this.offset.y -= climbed;
        this.previous = { ...before.position, y: this.state.position.y };
      }
    }
    if (this.pending.length > MAX_PENDING) {
      this.pending.splice(0, this.pending.length - MAX_PENDING);
    }

    const keep = Math.exp(-SMOOTHING_PER_SECOND * seconds);
    this.offset.x *= keep;
    this.offset.y *= keep;
    this.offset.z *= keep;
    const eyeHeight = this.state.crouching ? PLAYER.crouchEyeHeight : PLAYER.eyeHeight;
    this.eyeHeight = eyeHeight + (this.eyeHeight - eyeHeight) * keep;
    return steps;
  }

  /** Accepts the server's answer. */
  correct({ self, lastSeq }: Answer): void {
    this.pending = this.pending.filter((step) => step.seq > lastSeq);
    const { position: before } = this.state;
    this.state = this.pending.reduce(
      (state, step) => stepMovement(this.map, state, step),
      self,
    );

    const { position: after } = this.state;
    const shift = { x: after.x - before.x, y: after.y - before.y, z: after.z - before.z };
    this.previous = add(this.previous, shift);
    this.offset = add(this.offset, { x: -shift.x, y: -shift.y, z: -shift.z });
    if (Math.hypot(this.offset.x, this.offset.y, this.offset.z) > MAX_SMOOTHED_METRES) {
      this.offset = { x: 0, y: 0, z: 0 };
    }
  }

  /** Where the player's feet are. */
  get position(): Vec3 {
    return this.state.position;
  }

  /** Where to draw the player's feet, which is smoother. */
  get viewPosition(): Vec3 {
    const share = this.unusedSeconds / STEP_SECONDS;
    const { position } = this.state;
    return {
      x: this.previous.x + (position.x - this.previous.x) * share + this.offset.x,
      y: this.previous.y + (position.y - this.previous.y) * share + this.offset.y,
      z: this.previous.z + (position.z - this.previous.z) * share + this.offset.z,
    };
  }
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
