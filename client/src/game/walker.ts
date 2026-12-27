import { PLAYER, forestParts, villageFloors, villageParts, type Box, type GameMap, type Vec3 } from '@snowbattle/shared';

/** Metres between two footsteps. */
export const STRIDE = 1.9;
/** Moving further than this at once is a respawn, not a walk. */
const TELEPORT_METRES = 3;
const TOUCHING_METRES = 0.02;

export type Surface = 'snow' | 'wood';

export interface Footfall {
  kind: 'step' | 'jump' | 'land';
  surface: Surface;
}

/** Works out from where a player's feet are when they step, jump and land. */
export class Walker {
  private feet?: Vec3;
  /** What they stand on, or undefined in the air. */
  private surface?: Surface;
  private walked = 0;

  constructor(private readonly map: GameMap) {}

  /** Call this with every new position. */
  move(to: Vec3): Footfall | undefined {
    const from = this.feet;
    const before = this.surface;
    const surface = surfaceUnder(this.map, to);
    this.feet = to;
    this.surface = surface;
    if (!from || Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) > TELEPORT_METRES) {
      this.walked = 0;
      return undefined;
    }

    if (!surface) {
      // Without going up they only walked off an edge.
      return before && to.y > from.y ? { kind: 'jump', surface: before } : undefined;
    }
    if (!before) {
      this.walked = 0;
      return { kind: 'land', surface };
    }
    this.walked += Math.hypot(to.x - from.x, to.z - from.z);
    if (this.walked < STRIDE) return undefined;
    this.walked %= STRIDE;
    return { kind: 'step', surface };
  }
}

/** What is wooden on each map. Everything else has snow on it. */
const WOODEN: Record<string, (ground: Box, feet: Vec3) => boolean> = {
  forest: (ground) => forestParts.tower.includes(ground),
  // Indoors. The terraces on the second floor, beyond x = ±5, are snowy.
  house: ({ max }, { x, z }) =>
    Math.abs(x) < 11 && Math.abs(z) < 8 && !(max.y === 6.5 && Math.abs(x) > 5.1),
  village: (ground, { x, y, z }) =>
    villageParts.wood.includes(ground) ||
    (y < 0.1 && villageFloors.some(({ min, max }) => x > min.x && x < max.x && z > min.z && z < max.z)),
};

function surfaceUnder(map: GameMap, feet: Vec3): Surface | undefined {
  const half = PLAYER.width / 2;
  const ground = map.solids.find(
    ({ min, max }) =>
      Math.abs(max.y - feet.y) < TOUCHING_METRES &&
      feet.x + half > min.x &&
      feet.x - half < max.x &&
      feet.z + half > min.z &&
      feet.z - half < max.z,
  );
  if (!ground) return undefined;
  return WOODEN[map.id]?.(ground, feet) ? 'wood' : 'snow';
}
