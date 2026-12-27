import { box, villageFloors, villageParts, type Box } from '@snowbattle/shared';
import * as THREE from 'three';
import { boards, boxes, bricks, fence, log, merged, noise, outerTrunks, rock, snowBlocks, snowMaterial, snowTopped, trees } from './kit';

export function buildVillage(): THREE.Object3D {
  const parts = villageParts;
  const snow = snowMaterial();

  const field = boxes([...parts.ground, box(0, -1.05, 0, 160, 1, 160)], snow);
  field.castShadow = false;

  return new THREE.Group().add(
    field,
    trees([...parts.trunks, ...outerTrunks(parts.ground)]),
    lights(),
    snowTopped(parts.rocks.map(rock), 0x7f8b94),
    snowTopped(parts.logs.flatMap(firewood), 0x7a5138),
    boxes(parts.largeWalls, boards(0x9a5b3a)),
    boxes(parts.smallWalls, boards(0x4f7a8c)),
    boxes(parts.chimneys, bricks(0x9b8f86)),
    boxes([...parts.roofs, ...parts.stallRoofs], snow),
    boxes([...parts.roofs, ...parts.stallRoofs].filter(({ min }) => min.y < 3.1).map(ceiling), boards(0x7d5236)),
    boxes([...parts.wood, ...villageFloors, ...fence(parts.ground)], boards(0xc08a55)),
    boxes([...parts.snowWalls, ...parts.planter], snowBlocks()),
    ...lift(),
  );
}

/** Boards below the snow on a roof, which also show as its edge. */
const ceiling = ({ min, max }: Box): Box => ({
  min: { x: min.x - 0.03, y: min.y - 0.02, z: min.z - 0.03 },
  max: { x: max.x + 0.03, y: min.y + 0.1, z: max.z + 0.03 },
});

/** Logs that fill the box, one row on top of the other. */
function firewood({ min, max }: Box): THREE.BufferGeometry[] {
  const size = 0.4;
  const [x, z] = [(min.x + max.x) / 2, (min.z + max.z) / 2];
  return Array.from({ length: Math.round(max.y / size) * 2 }, (_, i) =>
    log(box(x, Math.floor(i / 2) * size, z + (i % 2 ? 0.25 : -0.25), max.x - min.x, size, 0.5)),
  );
}

/** Coloured lights on the big fir in the square. */
function lights(): THREE.Object3D {
  const tree = new THREE.Group();
  [0xffc94d, 0xff5a4d, 0x58b8ff].forEach((color, kind) => {
    const bulbs = Array.from({ length: 10 }, (_, i) => {
      const up = (i + kind / 3) / 10;
      const angle = up * 20 + kind * 2.1;
      const radius = 2 * (1 - up) + 0.35 + 0.1 * noise(i);
      return new THREE.SphereGeometry(0.09, 6, 5).translate(Math.cos(angle) * radius, 3 + up * 4, Math.sin(angle) * radius);
    });
    const mesh = merged(bulbs, new THREE.MeshBasicMaterial({ color }));
    mesh.castShadow = false;
    tree.add(mesh);
  });
  return tree;
}

const CABLE = 6.8;

/** The ski lift on both sides. Its seats hang above everyone's reach. */
function lift(): THREE.Object3D[] {
  const steel = new THREE.MeshStandardMaterial({ color: 0x5c6872, roughness: 0.7 });
  const sides = [-20, 20];
  const seats = sides.flatMap((x) => [-24, -14, -3, 3, 14, 24].map((z) => ({ x, z })));
  return [
    boxes(
      [
        ...villageParts.pylons,
        ...villageParts.pylons.map(({ min, max }) => box((min.x + max.x) / 2, CABLE, (min.z + max.z) / 2, 1.6, 0.2, 0.3)),
        ...sides.map((x) => box(x, CABLE + 0.2, 0, 0.06, 0.06, 110)),
        ...seats.map(({ x, z }) => box(x, 5.4, z, 0.06, CABLE - 5.2, 0.06)),
      ],
      steel,
    ),
    boxes(
      seats.flatMap(({ x, z }) => [box(x, 4.8, z, 0.6, 0.1, 1.4), box(x + Math.sign(x) * 0.28, 4.8, z, 0.08, 0.7, 1.4)]),
      new THREE.MeshStandardMaterial({ color: 0xd9483b, roughness: 0.8 }),
    ),
  ];
}
