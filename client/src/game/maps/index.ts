import type { GameMap } from '@snowbattle/shared';
import type * as THREE from 'three';
import { buildForest } from './forest';
import { buildHouse } from './house';
import { buildPlainMap } from './plain';

/**
 * How each map looks, by map id. Maps that are not listed are drawn as plain
 * boxes. Everything the returned object holds is disposed with the map.
 */
const LOOKS: Record<string, (map: GameMap) => THREE.Object3D> = {
  forest: buildForest,
  house: buildHouse,
};

export function buildMap(map: GameMap): THREE.Object3D {
  return (LOOKS[map.id] ?? buildPlainMap)(map);
}
