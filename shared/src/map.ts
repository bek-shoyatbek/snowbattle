export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** An upright, axis-aligned box. */
export interface Box {
  min: Vec3;
  max: Vec3;
}

export interface Spawn {
  /** Where the player's feet go. */
  position: Vec3;
  /** Facing, in radians. 0 looks towards -z and positive turns left. */
  yaw: number;
}

/**
 * What the game needs to know about a map. Y is up and units are metres.
 *
 * `solids` is the only thing players collide with: ground, floors, walls, tree
 * trunks, crates and the invisible walls around the edge. Build stairs from
 * boxes that each rise by at most `PLAYER.stepHeight`. How a map looks is up to
 * the client.
 */
export interface GameMap {
  id: string;
  name: string;
  solids: readonly Box[];
  spawns: readonly Spawn[];
}

/** Makes a box from the centre of its base and its size. */
export function box(
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
): Box {
  return {
    min: { x: x - width / 2, y, z: z - depth / 2 },
    max: { x: x + width / 2, y: y + height, z: z + depth / 2 },
  };
}
