import { castleParts, forestParts, houseParts, villageParts, type Box, type GameMap } from '@snowbattle/shared';
import type * as THREE from 'three';
import { buildCastle } from './castle';
import { drawings } from './drawings';
import { buildForest } from './forest';
import { buildHouse } from './house';
import { buildPlainMap } from './plain';
import { buildVillage } from './village';

/**
 * How each map looks, by map id. Maps that are not listed are drawn as plain
 * boxes. Everything the returned object holds is disposed with the map.
 */
const LOOKS: Record<string, (map: GameMap) => THREE.Object3D> = {
  forest: buildForest,
  house: buildHouse,
  castle: buildCastle,
  village: buildVillage,
};

/** What has drawings on it. Where they go follows from the walls. */
export const PAINTED: Record<string, readonly Box[]> = {
  forest: forestParts.snowWalls,
  house: [...houseParts.outerWalls, ...houseParts.innerWalls],
  castle: [...castleParts.walls, ...castleParts.towers, ...castleParts.snowWalls],
  village: [...villageParts.largeWalls, ...villageParts.smallWalls, ...villageParts.snowWalls],
};

/**
 * Where the players of a room stand while they wait, and which way they look. It needs
 * about 7 m to the sides and 10 m to the front without anything in the way.
 */
const STAGES: Record<string, { x: number; y: number; z: number; yaw: number }> = {
  // Beside the tower, where no tree or rock is in the way
  forest: { x: 3, y: 0, z: 6, yaw: 2.48 },
  // In front of the door
  house: { x: 0, y: 0, z: 10, yaw: Math.PI },
  // In front of a gate
  castle: { x: 0, y: 0, z: 15.5, yaw: Math.PI },
  // Between two chalets, with the big fir behind them
  village: { x: 0.5, y: 0, z: 11, yaw: Math.PI },
};

export function stageOf(map: GameMap) {
  const { position, yaw } = map.spawns[0]!;
  return STAGES[map.id] ?? { ...position, yaw };
}

export function buildMap(map: GameMap): THREE.Object3D {
  const scenery = (LOOKS[map.id] ?? buildPlainMap)(map);
  const painted = PAINTED[map.id];
  if (painted) scenery.add(drawings(painted, map.solids));
  return scenery;
}
