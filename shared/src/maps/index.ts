import type { GameMap } from '../map.js';
import { forest } from './forest.js';
import { house } from './house.js';
import { practice } from './practice.js';

export { span } from './build.js';
export { forestParts } from './forest.js';
export { houseParts } from './house.js';

/** Every map that can be played. */
export const MAPS: readonly GameMap[] = [forest, house, practice];

export function findMap(id: string): GameMap | undefined {
  return MAPS.find((map) => map.id === id);
}
