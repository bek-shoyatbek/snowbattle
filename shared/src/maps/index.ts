import type { GameMap } from '../map.js';
import { castle } from './castle.js';
import { forest } from './forest.js';
import { house } from './house.js';
import { practice } from './practice.js';
import { village } from './village.js';

export { span } from './build.js';
export { castleParts } from './castle.js';
export { forestParts } from './forest.js';
export { houseParts } from './house.js';
export { villageFloors, villageParts } from './village.js';

/** Every map that can be played. */
export const MAPS: readonly GameMap[] = [forest, house, castle, village, practice];

export function findMap(id: string): GameMap | undefined {
  return MAPS.find((map) => map.id === id);
}
