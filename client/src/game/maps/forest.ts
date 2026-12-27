import { box, forestParts } from '@snowbattle/shared';
import * as THREE from 'three';
import { boards, boxes, fence, log, outerTrunks, rock, snowBlocks, snowMaterial, snowTopped, trees } from './kit';

export function buildForest(): THREE.Object3D {
  const { ground, trunks, rocks, logs, snowWalls, tower } = forestParts;
  const wood = boards(0xa9744a);

  const field = boxes([...ground, box(0, -1.05, 0, 160, 1, 160)], snowMaterial());
  field.castShadow = false;

  return new THREE.Group().add(
    field,
    trees([...trunks, ...outerTrunks(ground)]),
    snowTopped(rocks.map(rock), 0x7f8b94),
    snowTopped(logs.map(log), 0x6b4a35),
    boxes(snowWalls, snowBlocks()),
    boxes([...tower, ...fence(ground)], wood),
    boxes([box(0, 5.2, 0, 5.9, 0.18, 5.9)], snowMaterial()),
  );
}
