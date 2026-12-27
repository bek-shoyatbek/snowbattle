import { box, castleParts } from '@snowbattle/shared';
import * as THREE from 'three';
import { boxes, boards, fence, outerTrunks, rock, snowBlocks, snowMaterial, snowTopped, trees } from './kit';

/** One colour for each tower, so that players know where they are. */
const FLAGS = [0xd9483b, 0x2f7fd0, 0xe9a92c, 0x3f9a5f];
const FLAG_FOOT = 5.4;

export function buildCastle(): THREE.Object3D {
  const { ground, trunks, rocks, walls, towers, stairs, steps, ice, snowWalls } = castleParts;

  const field = boxes([...ground, box(0, -1.05, 0, 160, 1, 160)], snowMaterial());
  field.castShadow = false;

  return new THREE.Group().add(
    field,
    trees([...trunks, ...outerTrunks(ground)]),
    snowTopped(rocks.map(rock), 0x7f8b94),
    boxes([...walls, ...stairs, ...snowWalls], snowBlocks()),
    boxes([...towers, ...steps], tinted(0xc3dcec)),
    boxes(ice, new THREE.MeshStandardMaterial({ color: 0x7cc4e8, roughness: 0.15, flatShading: true })),
    boxes(fence(ground), boards(0xa9744a)),
    ...flags(),
  );
}

function tinted(color: number): THREE.Material {
  const material = snowBlocks();
  material.color.set(color);
  return material;
}

/** On the outer corners of the towers, above everyone's reach. */
function flags(): THREE.Object3D[] {
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
  const poles = corners.map(([x, z]) => box(x * 14, FLAG_FOOT, z * 14, 0.1, 3.6, 0.1));
  return [
    boxes(poles, boards(0x8a6242)),
    ...poles.map(({ min, max }, i) =>
      boxes(
        [box(max.x + 0.75, max.y - 1, (min.z + max.z) / 2, 1.5, 0.9, 0.04)],
        new THREE.MeshStandardMaterial({ color: FLAGS[i]!, roughness: 1 }),
      ),
    ),
  ];
}
