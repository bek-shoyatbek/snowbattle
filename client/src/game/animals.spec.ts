import { MAPS } from '@snowbattle/shared';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createAnimals } from './animals';

it.each(MAPS.map((map) => [map.id, map] as const))('keeps the animals away from the players in %s', (_, map) => {
  const { group, place, update } = createAnimals();
  const [birds, , rabbits] = group.children as THREE.InstancedMesh[];
  const { x, z } = map.solids[0]!.max;
  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  place(map);
  for (let i = 0; i < 1200; i++) {
    update(0.05);
    for (let bird = 0; bird < birds!.count; bird++) {
      birds!.getMatrixAt(bird, matrix);
      expect(at.setFromMatrixPosition(matrix).y).toBeGreaterThan(11);
    }
    for (let rabbit = 0; rabbit < rabbits!.count; rabbit++) {
      rabbits!.getMatrixAt(rabbit, matrix);
      at.setFromMatrixPosition(matrix);
      expect(Math.abs(at.x) > x || Math.abs(at.z) > z).toBe(true);
    }
  }
});
