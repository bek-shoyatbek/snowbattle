import {
  PLAYER,
  SNOWBALL,
  STEP_SECONDS,
  isClear,
  type BotLevel,
  type GameMap,
  type InputStep,
  type OtherPlayer,
  type ServerEvents,
  type Vec3,
} from '@snowbattle/shared';
import { PathFinder, distance } from './paths.js';

/** How good a bot is. Angles are in radians. */
interface Skill {
  /** Metres a bot can see, and only what is in front of it. */
  sight: number;
  /** From seeing somebody to throwing at them. */
  reactSeconds: number;
  /** Fastest turn in a second. */
  turn: number;
  /** Typical error of a throw. At 10 m, 0.08 is 0.8 m. */
  error: number;
  /** Time between throws, plus up to as much again. */
  pauseSeconds: number;
}

const SKILLS: Record<BotLevel, Skill> = {
  easy: { sight: 20, reactSeconds: 1.3, turn: 3, error: 0.24, pauseSeconds: 1.3 },
  normal: { sight: 30, reactSeconds: 0.7, turn: 5, error: 0.08, pauseSeconds: 0.6 },
  hard: { sight: 40, reactSeconds: 0.35, turn: 8, error: 0.04, pauseSeconds: 0.3 },
};

/** Closer than this, bots also notice who is behind them. */
const HEARING = 4;

/** Seconds between looking around. In between, a bot only keeps walking, turning and throwing. */
const LOOK_EVERY = 0.15;
/** Whoever is out of sight is searched for this long. */
const SEARCH_SECONDS = 5;
/** Distances to keep in a fight. */
const FIGHT = { near: 5, far: 11 };
/** How far bots go to hide while they make snowballs, and how many hiding places they consider. */
const HIDE = { metres: 8, places: 10 };
/** A bot that wants to walk but has not come this far in `STUCK_SECONDS` tries something else. */
const STUCK_METRES = 0.5;
const STUCK_SECONDS = 1;

type View = ServerEvents['snapshot'];

/** Somebody the bot sees or has just seen. */
interface Target {
  id: string;
  position: Vec3;
  velocity: Vec3;
  /** How high above their feet to aim, because the rest may be behind a wall. */
  aimAt: number;
  /** Seconds in sight, or since they were. */
  seenFor: number;
  hiddenFor: number;
}

/**
 * A player that the computer plays. It gets the same snapshots as people do and answers with
 * the same input, so the rules of the game are the same for it.
 */
export class Bot {
  private yaw = 0;
  private pitch = 0;
  /** Time not yet turned into steps. */
  private time = 0;
  private seq = 0;
  private untilLook: number;
  private target?: Target;
  /** Where the target was at the last look, to see how fast it moves. */
  private lastSeen: Vec3 = { x: 0, y: 0, z: 0 };
  /** The point the bot is on its way to, also while a fight holds it up. */
  private goal?: number;
  /** Points still to walk to. */
  private path: number[] = [];
  /** Set while going to a hiding place or sitting there. */
  private hiding = false;
  /** Whether it stops to fight whoever it met last, or throws on the way. */
  private stays = false;
  /** 1 right, -1 left. */
  private strafe = 1;
  private untilStrafe = 0;
  private untilThrow = 0;
  /** What this throw will miss by. */
  private miss = { yaw: 0, pitch: 0 };
  private hits = 0;
  /** Where the bot was when it last made progress, and how long ago. */
  private progress = { at: { x: 0, y: 0, z: 0 }, ago: 0 };
  private out = true;
  private readonly skill: Skill;

  constructor(
    private readonly map: GameMap,
    private readonly paths: PathFinder,
    level: BotLevel,
  ) {
    this.skill = SKILLS[level];
    // Not all in the same update.
    this.untilLook = Math.random() * LOOK_EVERY;
  }

  /** What the bot does in the next `seconds`. */
  act(view: View, seconds: number): InputStep[] {
    this.time += seconds;
    const count = Math.floor(this.time / STEP_SECONDS);
    this.time -= count * STEP_SECONDS;
    if (view.backIn > 0 || this.paths.points.length === 0) {
      this.out = true;
      return [];
    }
    if (this.out) this.comeBack(view);

    this.follow(view, seconds);
    this.untilLook -= seconds;
    if (this.untilLook <= 0) {
      this.untilLook += LOOK_EVERY;
      this.look(view);
      this.plan(view);
    }
    const stuck = this.isStuck(view, seconds);
    const moves = this.move(view, seconds);
    const throwing = this.aim(view, seconds, moves);
    return Array.from({ length: count }, (_, i) => ({
      seq: ++this.seq,
      forward: moves.forward,
      right: moves.right,
      jump: stuck,
      crouch: moves.crouch,
      sprint: moves.sprint,
      yaw: this.yaw,
      pitch: this.pitch,
      throwing: throwing && i === 0,
      reload: !this.target && view.carried <= SNOWBALL.carried / 2,
    }));
  }

  private comeBack(view: View): void {
    this.out = false;
    this.yaw = wrap(view.yaw);
    this.pitch = 0;
    this.target = undefined;
    this.goal = undefined;
    this.path = [];
    this.hiding = false;
    this.hits = 0;
    this.miss = { yaw: this.error(), pitch: this.error() / 2 };
    this.progress = { at: view.self.position, ago: 0 };
  }

  /** Keeps the eyes on the target between two looks. */
  private follow({ others }: View, seconds: number): void {
    const { target } = this;
    if (!target) return;
    if (target.hiddenFor > 0) {
      target.hiddenFor += seconds;
      if (target.hiddenFor > SEARCH_SECONDS) this.target = undefined;
      return;
    }
    target.seenFor += seconds;
    const now = others.find(({ id }) => id === target.id);
    if (now) target.position = now.position;
    else this.target = undefined;
  }

  /** Finds the closest player in sight. */
  private look({ self, others, hits }: View): void {
    const eyes = eyesOf(self);
    // Whoever is hit looks all around.
    const alert = hits > this.hits;
    this.hits = hits;
    const seen = others
      .map((other) => ({ other, away: distance(other.position, self.position) }))
      .filter(({ other, away }) => away < this.skill.sight && (alert || away < HEARING || this.isInFront(self.position, other)))
      .sort((a, b) => a.away - b.away);
    for (const { other } of seen) {
      const aimAt = this.visiblePart(eyes, other);
      if (aimAt === undefined) continue;
      const before = this.target?.id === other.id ? this.target : undefined;
      if (!before) this.stays = Math.random() < 0.5;
      const known = before?.hiddenFor === 0 && before.seenFor > 0;
      this.target = {
        id: other.id,
        position: other.position,
        velocity: known ? speedBetween(this.lastSeen, other.position) : { x: 0, y: 0, z: 0 },
        aimAt,
        seenFor: known ? before.seenFor : 0,
        hiddenFor: 0,
      };
      this.lastSeen = other.position;
      return;
    }
    if (this.target?.hiddenFor === 0) this.target.hiddenFor = STEP_SECONDS;
  }

  private isInFront(from: Vec3, { id, position }: OtherPlayer): boolean {
    return id === this.target?.id || Math.abs(wrap(yawTo(from, position) - this.yaw)) < 1.1;
  }

  /** The height above the feet of `other` that the bot can see: the body, only the head, or nothing. */
  private visiblePart(eyes: Vec3, { position: { x, y, z }, crouching }: OtherPlayer): number | undefined {
    const height = crouching ? PLAYER.crouchHeight : PLAYER.height;
    return [height * 0.55, height * 0.9].find((part) => isClear(eyes, { x, y: y + part, z }, this.map.solids));
  }

  /** Decides where to go. */
  private plan({ self, others, carried, reloading }: View): void {
    const { target } = this;
    if (!reloading) this.hiding = false;
    else if (target && !this.hiding && carried === 0) this.hide(self.position, target);
    // Whoever is in sight doesn't change where the bot goes, unless it is close enough for a fight.
    if (this.hiding || (this.path.length > 0 && !target?.hiddenFor)) return;

    if (target) {
      const goal = this.paths.nearest(target.position);
      if (this.path.at(-1) !== goal) this.goTo(self.position, goal);
      return;
    }
    this.goal ??= this.newGoal(others);
    this.goTo(self.position, this.goal);
  }

  /** Often where somebody is, so that there is something to do on large maps with few players. */
  private newGoal(others: readonly OtherPlayer[]): number {
    const somebody = Math.random() < 0.4 ? this.pick(others) : undefined;
    if (somebody) return this.paths.nearest(somebody.position);
    return this.pick(Math.random() < 0.5 ? this.paths.low : this.paths.high)!;
  }

  private pick<T>(list: readonly T[]): T | undefined {
    return list[Math.floor(Math.random() * list.length)];
  }

  private goTo(from: Vec3, goal: number): void {
    this.path = this.paths.route(this.path[0] ?? this.start(from), goal);
  }

  /** The closest point without a wall in between. */
  private start(from: Vec3): number {
    const close = this.paths.points
      .map((point, i) => ({ point, i, away: distance(point, from) }))
      .filter(({ point, away }) => away < 5 && Math.abs(point.y - from.y) <= 1)
      .sort((a, b) => a.away - b.away);
    return close.find(({ point }) => this.fitsBetween(from, point))?.i ?? this.paths.nearest(from);
  }

  /** Whether the feet and the head get from one place to the other, on both sides of the body. */
  private fitsBetween(from: Vec3, to: Vec3): boolean {
    const yaw = yawTo(from, to);
    const side = { x: 0.3 * Math.cos(yaw), z: -0.3 * Math.sin(yaw) };
    return [-1, 1].every((left) =>
      [PLAYER.stepHeight + 0.05, PLAYER.height - 0.05].every((up) => {
        const beside = ({ x, y, z }: Vec3) => ({ x: x + left * side.x, y: y + up, z: z + left * side.z });
        return isClear(beside(from), beside(to), this.map.solids);
      }),
    );
  }

  /** Looks for a place close by where the target can't see a sitting player. */
  private hide(from: Vec3, target: Target): void {
    const eyes = { ...target.position, y: target.position.y + PLAYER.eyeHeight };
    const places = this.paths.points
      .map((point, i) => ({ point, i, away: distance(point, from) }))
      .filter(({ away }) => away < HIDE.metres)
      .sort((a, b) => a.away - b.away)
      .filter(({ point }) => !isClear(eyes, { ...point, y: point.y + PLAYER.crouchHeight }, this.map.solids))
      .slice(0, HIDE.places);
    const start = this.start(from);
    for (const { i } of places) {
      const route = this.paths.route(start, i, HIDE.metres);
      if (route.length === 0) continue;
      this.path = route;
      this.hiding = true;
      return;
    }
  }

  /** The keys to hold down. */
  private move({ self }: View, seconds: number) {
    const { target } = this;
    const { x, y, z } = self.position;
    for (let next = this.next(); next; next = this.next()) {
      const flat = Math.hypot(next.x - x, next.z - z);
      if (flat < 1 && Math.abs(next.y - y) > 1.2) {
        // It fell off the way, so `plan` looks for a new one from down here.
        this.path = [];
        break;
      }
      if (flat > 0.35) break;
      this.path.shift();
      if (this.path.length > 0) continue;
      // It is there. Whoever it came for has gone.
      this.goal = undefined;
      if (target?.hiddenFor) this.target = undefined;
    }
    const next = this.next();
    const fighting = target?.hiddenFor === 0 && !this.hiding;
    const away = target ? distance(target.position, self.position) : 0;

    if (fighting && away < FIGHT.far && (this.stays || !next)) {
      this.path = [];
      this.untilStrafe -= seconds;
      if (this.untilStrafe <= 0) {
        this.untilStrafe = 0.4 + Math.random();
        this.strafe = -this.strafe;
      }
      return { forward: away < FIGHT.near ? -1 : 0, right: this.strafe, crouch: false, sprint: false };
    }
    if (!next) return { forward: 0, right: 0, crouch: this.hiding, sprint: false };

    const wanted = yawTo(self.position, next);
    // Faces where it walks, unless there is somebody to look at.
    if (!fighting) this.turnTo(wanted, 0, seconds);
    const angle = wrap(wanted - this.yaw);
    // The same eight directions that keys have.
    return {
      forward: Math.round(Math.cos(angle)),
      right: -Math.round(Math.sin(angle)),
      crouch: false,
      sprint: !fighting,
    };
  }

  private next(): Vec3 | undefined {
    return this.path.length > 0 ? this.paths.points[this.path[0]!] : undefined;
  }

  /** Turns towards the target and says whether to throw now. */
  private aim({ self, carried, reloading }: View, seconds: number, { forward, right }: { forward: number; right: number }): boolean {
    this.untilThrow -= seconds;
    const { target } = this;
    if (!target || (this.hiding && (forward !== 0 || right !== 0))) return false;
    if (target.hiddenFor > 0) {
      // Watches the place where the target went, but only when not walking.
      if (this.path.length === 0) this.turnTo(yawTo(self.position, target.position), 0, seconds);
      return false;
    }
    const hand = eyesOf(self).y - 0.2;
    const flight = distance(target.position, self.position) / SNOWBALL.speed;
    const at = {
      x: target.position.x + target.velocity.x * flight,
      y: target.position.y + target.aimAt,
      z: target.position.z + target.velocity.z * flight,
    };
    const flat = Math.hypot(at.x - self.position.x, at.z - self.position.z);
    const drop = (SNOWBALL.gravity / 2) * (flat / SNOWBALL.speed) ** 2;
    const yaw = yawTo(self.position, at) + this.miss.yaw;
    const pitch = Math.atan2(at.y - hand + drop, flat) + this.miss.pitch;
    const ready = this.turnTo(yaw, pitch, seconds);
    if (!ready || reloading || carried === 0 || target.seenFor < this.skill.reactSeconds || this.untilThrow > 0) return false;
    this.untilThrow = this.skill.pauseSeconds * (1 + Math.random());
    this.miss = { yaw: this.error(), pitch: this.error() / 2 };
    return true;
  }

  /** Small errors are more likely than large ones. */
  private error(): number {
    return (Math.random() + Math.random() + Math.random() - 1.5) * 2 * this.skill.error;
  }

  /** Returns true when the bot looks there. */
  private turnTo(yaw: number, pitch: number, seconds: number): boolean {
    const most = this.skill.turn * seconds;
    const turn = wrap(yaw - this.yaw);
    const tilt = pitch - this.pitch;
    this.yaw = wrap(this.yaw + clamp(turn, most));
    this.pitch = clamp(this.pitch + clamp(tilt, most), 1.5);
    return Math.abs(turn) <= most && Math.abs(tilt) <= most;
  }

  /** Notices when something is in the way, and picks another way. */
  private isStuck({ self }: View, seconds: number): boolean {
    this.progress.ago += seconds;
    if (this.path.length === 0 || distance(self.position, this.progress.at) > STUCK_METRES) {
      this.progress = { at: self.position, ago: 0 };
      return false;
    }
    if (this.progress.ago < STUCK_SECONDS) return false;
    this.progress = { at: self.position, ago: 0 };
    this.path = [];
    this.goal = undefined;
    this.target = undefined;
    this.hiding = false;
    return true;
  }
}

function eyesOf({ position: { x, y, z }, crouching }: Pick<View['self'], 'position' | 'crouching'>): Vec3 {
  return { x, y: y + (crouching ? PLAYER.crouchEyeHeight : PLAYER.eyeHeight), z };
}

/** The `yaw` to look from one place to another. */
function yawTo(from: Vec3, to: Vec3): number {
  return Math.atan2(from.x - to.x, from.z - to.z);
}

function speedBetween(before: Vec3, now: Vec3): Vec3 {
  return { x: (now.x - before.x) / LOOK_EVERY, y: 0, z: (now.z - before.z) / LOOK_EVERY };
}

/** The same angle, from -π to π. */
function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function clamp(value: number, most: number): number {
  return Math.max(-most, Math.min(most, value));
}
