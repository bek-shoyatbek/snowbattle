import {
  LOOKS,
  MATCH,
  SNOWBALL,
  SNOWBALL_KINDS,
  STEP_SECONDS,
  bodyAt,
  flySnowball,
  isClear,
  levelFor,
  stepMovement,
  throwSnowball,
  type Box,
  type Character,
  type GameMap,
  type InputStep,
  type Mode,
  type MoveInput,
  type MoveState,
  type ServerEvents,
  type Snowball,
  type Splat,
  type Vec3,
} from '@snowbattle/shared';

/** Most time a player can catch up on at once after their connection stalls. */
const MAX_CATCH_UP_SECONDS = 0.5;
/** Steps left waiting beyond this are dropped, so lag cannot build up. */
const MAX_WAITING_STEPS = 15;
/** After this long without input, the player is moved as if no keys are held. */
const SILENT_AFTER_SECONDS = 0.5;
/** Players and snowballs below this height have fallen out of the map. */
const LOWEST_Y = -20;

interface Player {
  number: number;
  /** Missing until the player has sent one. */
  name?: string;
  character: Character;
  move: MoveState;
  yaw: number;
  pitch: number;
  waiting: InputStep[];
  lastSeq: number;
  /** Time the player may still use up. This is what stops speed cheats. */
  budget: number;
  silentFor: number;
  carried: number;
  /** Seconds until the new snowballs are ready, or 0 when not reloading. */
  reloadFor: number;
  /** Seconds until the player can throw again. */
  throwWait: number;
  hits: number;
  /** Hits that count towards better snowballs. */
  upgradeHits: number;
  /** Hearts still to lose to fire. */
  burns: number;
  /** Seconds until the next of them. */
  burnWait: number;
  /** Who gets the points if the fire knocks this player out. */
  burnedBy: string;
  points: number;
  knockouts: number;
  /** Seconds until a knocked out player comes back, or 0 while they play. */
  outFor: number;
}

interface ThrownSnowball extends Snowball {
  owner: string;
  level: number;
}

/** One running game: the players on a map, where they are, and their snowballs. */
export class World {
  private readonly players = new Map<string, Player>();
  private snowballs: ThrownSnowball[] = [];
  /** Where snowballs landed during the last `advance`. */
  private splats: Splat[] = [];
  private nextSpawn = 0;
  /** Seconds until the match ends or, when it is over, until the next one. */
  private matchLeft: number = MATCH.seconds;
  private matchOver = false;

  constructor(
    readonly map: GameMap,
    readonly mode: Mode = 'simple',
  ) {
    if (map.spawns.length === 0) throw new Error(`Map "${map.id}" has no spawns`);
  }

  /** Puts a new player on a spawn and returns which way they face. */
  addPlayer(id: string): { yaw: number } {
    if (this.players.size === 0) this.startMatch();
    const spawn = this.takeSpawn();
    const number = this.freeNumber();
    this.players.set(id, {
      number,
      character: { coat: this.freeCoat(id, number - 1), hatColor: 0, hat: 0, skin: 0 },
      ...spawn,
      pitch: 0,
      waiting: [],
      lastSeq: 0,
      budget: 0,
      silentFor: 0,
      ...freshFighter(),
      upgradeHits: 0,
      points: 0,
      knockouts: 0,
    });
    return { yaw: spawn.yaw };
  }

  removePlayer(id: string): void {
    this.players.delete(id);
  }

  /** Queues steps the player sent. They are used up by `advance`. */
  receive(id: string, steps: readonly InputStep[]): void {
    const player = this.players.get(id);
    if (!player) return;
    let newest = player.waiting.at(-1)?.seq ?? player.lastSeq;
    for (const step of steps) {
      if (step.seq <= newest) continue;
      newest = step.seq;
      player.waiting.push(step);
    }
    player.silentFor = 0;
  }

  /** Moves everyone and everything forward by `seconds` of real time. */
  advance(seconds: number): void {
    this.runMatch(seconds);
    // Before the players, so a new snowball is seen in the hand at least once.
    this.moveSnowballs(seconds);
    for (const [id, player] of this.players) {
      this.burn(player, seconds);
      if (player.outFor > 0) {
        this.sitOut(player, seconds);
        continue;
      }
      player.budget = Math.min(player.budget + seconds, MAX_CATCH_UP_SECONDS);
      player.silentFor += seconds;
      this.useSteps(id, player);
      if (player.move.position.y < LOWEST_Y) {
        player.move = this.takeSpawn().move;
      }
    }
  }

  /** What one player gets to see, or undefined if they are not in the game. */
  snapshotFor(id: string, time: number): ServerEvents['snapshot'] | undefined {
    const self = this.players.get(id);
    if (!self) return undefined;
    const others = [...this.players]
      .filter(([otherId, { outFor }]) => otherId !== id && outFor === 0)
      .map(([otherId, { move, yaw, pitch, burns }]) => ({
        id: otherId,
        position: move.position,
        yaw,
        pitch,
        burning: burns > 0,
      }));
    return {
      time,
      lastSeq: self.lastSeq,
      self: self.move,
      yaw: self.yaw,
      carried: self.carried,
      reloading: self.reloadFor > 0,
      hits: self.hits,
      upgradeHits: self.upgradeHits,
      burning: self.burns > 0,
      knockouts: self.knockouts,
      backIn: self.outFor,
      others,
      snowballs: this.snowballs.map(({ position, velocity, level }) => ({ position, velocity, level })),
      splats: this.splats,
    };
  }

  rename(id: string, name: string): void {
    const player = this.players.get(id);
    if (player) player.name = name;
  }

  /** Changes how a player looks. When someone else wears the coat, they get another one. */
  dress(id: string, character: Character): void {
    const player = this.players.get(id);
    if (player) player.character = { ...character, coat: this.freeCoat(id, character.coat) };
  }

  match(): ServerEvents['match'] {
    const scores = [...this.players]
      .map(([id, { number, name, character, points, knockouts }]) => ({
        id,
        name: name ?? `Player ${number}`,
        character,
        points,
        knockouts,
      }))
      .sort((a, b) => b.points - a.points);
    return { secondsLeft: Math.ceil(this.matchLeft), over: this.matchOver, scores };
  }

  private runMatch(seconds: number): void {
    this.matchLeft -= seconds;
    if (this.matchLeft > 0) return;
    if (this.matchOver) {
      this.startMatch();
    } else {
      this.matchOver = true;
      this.matchLeft = MATCH.breakSeconds;
    }
  }

  /** Everyone stays where they are. Nobody is still knocked out after the break. */
  private startMatch(): void {
    this.matchOver = false;
    this.matchLeft = MATCH.seconds;
    for (const player of this.players.values()) {
      Object.assign(player, freshFighter(), { upgradeHits: 0, points: 0, knockouts: 0 });
    }
  }

  /** The lowest player number that nobody has. */
  private freeNumber(): number {
    const taken = new Set([...this.players.values()].map(({ number }) => number));
    let number = 1;
    while (taken.has(number)) number++;
    return number;
  }

  /** The coat `wish`, or the next one that nobody else wears. */
  private freeCoat(id: string, wish: number): number {
    const taken = new Set(
      [...this.players].filter(([otherId]) => otherId !== id).map(([, { character }]) => character.coat),
    );
    const coats = LOOKS.coat.map((_, i) => (wish + i) % LOOKS.coat.length);
    return coats.find((coat) => !taken.has(coat)) ?? wish;
  }

  private useSteps(id: string, player: Player): void {
    while (player.budget >= STEP_SECONDS) {
      const step = player.waiting.shift();
      if (step) {
        player.lastSeq = step.seq;
        player.yaw = step.yaw;
        player.pitch = step.pitch;
      } else if (player.silentFor < SILENT_AFTER_SECONDS) {
        break;
      }
      const input: MoveInput = step ?? { forward: 0, right: 0, jump: false, yaw: player.yaw };
      player.move = stepMovement(this.map, player.move, input);
      this.useSnowballs(id, player, step);
      player.budget -= STEP_SECONDS;
    }
    const extra = player.waiting.length - MAX_WAITING_STEPS;
    if (extra > 0) player.waiting.splice(0, extra);
  }

  /** Throws or reloads for one step. `step` is missing for a silent player. */
  private useSnowballs(id: string, player: Player, step: InputStep | undefined): void {
    player.throwWait = Math.max(0, player.throwWait - STEP_SECONDS);
    if (player.reloadFor > 0) {
      player.reloadFor = Math.max(0, player.reloadFor - STEP_SECONDS);
      if (player.reloadFor === 0) player.carried = SNOWBALL.carried;
      return;
    }
    if (step?.throwing && player.throwWait === 0) {
      const ball = throwSnowball(player.move.position, player.yaw, player.pitch);
      this.snowballs.push({ ...ball, owner: id, level: levelFor(player.upgradeHits) });
      player.carried--;
      player.throwWait = SNOWBALL.throwSeconds;
    }
    if (player.carried === 0 || (step?.reload && player.carried < SNOWBALL.carried)) {
      player.reloadFor = SNOWBALL.reloadSeconds;
    }
  }

  // shortcut: hits use where players are now, not what a laggy thrower saw. Rewind them if aiming online feels unfair.
  private moveSnowballs(seconds: number): void {
    const bodies = new Map<Box, string>();
    for (const [id, { move, outFor }] of this.players) {
      if (outFor === 0) bodies.set(bodyAt(move.position), id);
    }

    const flying: typeof this.snowballs = [];
    this.splats = [];
    for (const ball of this.snowballs) {
      const targets = [...bodies].filter(([, id]) => id !== ball.owner).map(([body]) => body);
      const { hit, ...moved } = flySnowball(ball, seconds, [...this.map.solids, ...targets]);
      if (hit) {
        this.splats.push({ ...moved.position, level: ball.level });
        for (const body of targets) {
          if (body === hit || this.isInBlast(body, moved.position, ball.level)) {
            this.hit(this.players.get(bodies.get(body)!)!, ball);
          }
        }
      } else if (moved.position.y > LOWEST_Y) {
        flying.push({ ...ball, ...moved });
      }
    }
    this.snowballs = flying;
  }

  /** Whether a snowball that lands at `at` also hits this body from a distance. Walls and crates protect. */
  private isInBlast({ min, max }: Box, at: Vec3, level: number): boolean {
    const { blast } = SNOWBALL_KINDS[level]!;
    const middle = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
    const distance = Math.hypot(middle.x - at.x, middle.y - at.y, middle.z - at.z);
    return distance <= blast && isClear(at, middle, this.map.solids);
  }

  private hit(victim: Player, { owner, level }: ThrownSnowball): void {
    // Between matches snowballs are harmless.
    if (this.matchOver || victim.outFor > 0) return;
    // Missing if they left while the snowball was in the air.
    const thrower = this.players.get(owner);
    if (thrower) {
      thrower.points += MATCH.hitPoints;
      if (this.mode === 'gun') thrower.upgradeHits++;
    }
    const { hearts, burns } = SNOWBALL_KINDS[level]!;
    if (burns > 0) Object.assign(victim, { burns, burnWait: SNOWBALL.burnSeconds, burnedBy: owner });
    this.hurt(victim, hearts, thrower);
  }

  /** Takes a heart from a burning player whenever it is time. */
  private burn(player: Player, seconds: number): void {
    if (player.burns === 0) return;
    player.burnWait -= seconds;
    if (player.burnWait > 0) return;
    player.burnWait += SNOWBALL.burnSeconds;
    player.burns--;
    if (!this.matchOver) this.hurt(player, 1, this.players.get(player.burnedBy));
  }

  private hurt(victim: Player, hearts: number, thrower: Player | undefined): void {
    victim.hits = Math.min(victim.hits + hearts, SNOWBALL.hitsToKnockOut);
    if (victim.hits < SNOWBALL.hitsToKnockOut) return;
    victim.outFor = SNOWBALL.knockOutSeconds;
    victim.burns = 0;
    // A knockout costs one upgrade.
    victim.upgradeHits = SNOWBALL_KINDS[Math.max(0, levelFor(victim.upgradeHits) - 1)]!.fromHits;
    if (!thrower) return;
    thrower.knockouts++;
    thrower.points += MATCH.knockOutPoints;
  }

  /** Ignores what a knocked out player sends, and brings them back in time. */
  private sitOut(player: Player, seconds: number): void {
    player.lastSeq = player.waiting.at(-1)?.seq ?? player.lastSeq;
    player.waiting = [];
    player.outFor -= seconds;
    if (player.outFor <= 0) Object.assign(player, this.takeSpawn(), { pitch: 0 }, freshFighter());
  }

  private takeSpawn(): { move: MoveState; yaw: number } {
    const { position, yaw } = this.map.spawns[this.nextSpawn++ % this.map.spawns.length]!;
    return {
      move: { position: { ...position }, velocity: { x: 0, y: 0, z: 0 }, grounded: false },
      yaw,
    };
  }
}

/** Unhurt and with a full set of snowballs. */
function freshFighter() {
  return { carried: SNOWBALL.carried, reloadFor: 0, throwWait: 0, hits: 0, burns: 0, burnWait: 0, burnedBy: '', outFor: 0 };
}
