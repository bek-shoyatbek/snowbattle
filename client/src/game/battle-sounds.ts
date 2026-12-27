import { SNOWBALL, bodyAt, type GameMap, type ServerEvents, type Vec3 } from '@snowbattle/shared';
import type { Play } from './speaker';
import { Walker, type Footfall } from './walker';

type Snapshot = ServerEvents['snapshot'];

/** Your own steps are quieter, so that you can hear others coming. */
const OWN_STEP_VOLUME = 0.45;

/** Turns what happens in the game into sounds, by comparing each snapshot with the one before. */
export class BattleSounds {
  private previous?: Snapshot;
  private readonly self: Walker;
  private readonly others = new Map<string, Walker>();
  /** Where this player is on their own screen, which is ahead of the server. */
  private feet?: Vec3;
  private stopReload = () => {};

  constructor(
    private readonly map: GameMap,
    private readonly play: Play,
  ) {
    this.self = new Walker(map);
  }

  /** Call this every frame with where this player's feet are. */
  moveSelf(feet: Vec3): void {
    this.feet = feet;
    this.walk(this.self.move(feet), OWN_STEP_VOLUME);
  }

  receive(next: Snapshot): void {
    const { previous } = this;
    this.previous = next;
    this.moveOthers(next, previous !== undefined);
    if (!previous) return;
    this.hearThrows(next);
    this.hearSplats(previous, next);
    this.hearSelf(previous, next);
  }

  private hearSelf(previous: Snapshot, next: Snapshot): void {
    const isOut = next.backIn > 0;
    if (isOut || !next.reloading) this.stopReload();
    else if (!previous.reloading) this.stopReload = this.play('reload');
    if (isOut && previous.backIn === 0) this.play('knockout');
    if (!isOut && previous.backIn > 0) this.play('respawn');
    if (next.knockouts > previous.knockouts) this.play('score');
  }

  private hearThrows({ self, others, snowballs }: Snapshot): void {
    for (const { position, velocity } of snowballs) {
      // Gravity changes the speed right away, so only a new snowball has exactly this one.
      const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
      if (Math.abs(speed - SNOWBALL.speed) > 1e-6) continue;
      const toSelf = distance(self.position, position);
      const isOwn = others.every((other) => toSelf <= distance(other.position, position));
      this.play('throw', isOwn ? {} : { at: position });
    }
  }

  private hearSplats(previous: Snapshot, next: Snapshot): void {
    const isHit = next.hits > previous.hits;
    for (const splat of next.splats) {
      // The server moves snowballs before players, so they hit where players were.
      if (isHit && touches(previous.self.position, splat)) {
        // The knockout sound already starts with a hit.
        if (next.backIn === 0) this.play('hit', { at: this.asSeen(splat, previous.self.position) });
        continue;
      }
      const victim = previous.others.find(({ position }) => touches(position, splat));
      const isOut = victim && !next.others.some(({ id }) => id === victim.id);
      this.play(isOut ? 'knockout' : victim ? 'hit' : 'splat', { at: splat });
    }
  }

  /** Keeps a hit on the right side of a player who has already moved on. */
  private asSeen(at: Vec3, self: Vec3): Vec3 {
    const feet = this.feet ?? self;
    return { x: at.x + feet.x - self.x, y: at.y + feet.y - self.y, z: at.z + feet.z - self.z };
  }

  private moveOthers({ others }: Snapshot, announce: boolean): void {
    const present = new Set(others.map(({ id }) => id));
    for (const id of this.others.keys()) if (!present.has(id)) this.others.delete(id);
    for (const { id, position } of others) {
      let walker = this.others.get(id);
      if (!walker) {
        walker = new Walker(this.map);
        this.others.set(id, walker);
        if (announce) this.play('respawn', { at: position });
      }
      this.walk(walker.move(position), 1, position);
    }
  }

  private walk(footfall: Footfall | undefined, volume: number, at?: Vec3): void {
    if (!footfall) return;
    const { kind, surface } = footfall;
    if (kind === 'jump') this.play('jump', { at });
    const landing = kind === 'land';
    this.play(`step-${surface}`, {
      at,
      volume: landing ? volume * 1.7 : volume,
      rate: landing ? 0.75 : 1,
    });
  }
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Whether a snowball that landed here hit the player whose feet are at `feet`. */
function touches(feet: Vec3, splat: Vec3): boolean {
  const { min, max } = bodyAt(feet);
  const reach = SNOWBALL.radius + 0.01;
  return (['x', 'y', 'z'] as const).every(
    (axis) => splat[axis] >= min[axis] - reach && splat[axis] <= max[axis] + reach,
  );
}
