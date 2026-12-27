import { box, houseParts, span } from '@snowbattle/shared';
import * as THREE from 'three';
import { boards, boxes, bricks, fence, outerTrunks, snowBlocks, snowMaterial, trees } from './kit';

export function buildHouse(): THREE.Object3D {
  const parts = houseParts;
  const snow = snowMaterial();

  const field = boxes([...parts.ground, box(0, -1.05, 0, 160, 1, 160)], snow);
  field.castShadow = false;

  return new THREE.Group().add(
    field,
    trees([...parts.trunks, ...outerTrunks(parts.ground)]),
    boxes([...parts.outerWalls, ...parts.parapets], boards(0xb5573c)),
    boxes(parts.innerWalls, boards(0xe9dcc0)),
    boxes(parts.chimney, bricks(0xa85a48)),
    boxes([...parts.floors, ...parts.roof, groundFloor], boards(0x9c6b45)),
    boxes([...parts.stairs, ...parts.wood], boards(0xc08a55)),
    boxes([...parts.rails, ...fence(parts.ground)], boards(0xf4ede0)),
    boxes(parts.fabric, new THREE.MeshStandardMaterial({ color: 0x3f6f9f, roughness: 1 })),
    boxes(parts.snowWalls, snowBlocks()),
    boxes([...terraceSnow, ...parapetSnow()], snow),
    gable(snow),
    ...fires(),
  );
}

/** Boards over the ground, thin enough not to need a step. */
const groundFloor = span(-10.85, -0.1, -7.85, 10.85, 0.02, 7.85);

const terraceSnow = [
  span(-10.85, 6.5, -7.85, -5.1, 6.53, 7.85),
  span(5.1, 6.5, -7.85, 10.85, 6.53, 7.85),
];

/** Wraps the top edge, level with where players stand on it. */
function parapetSnow() {
  return houseParts.parapets.map(({ min, max }) => ({
    min: { x: min.x - 0.05, y: max.y - 0.1, z: min.z - 0.05 },
    max: { x: max.x + 0.05, y: max.y + 0.02, z: max.z + 0.05 },
  }));
}

/** The snowy roof. It is out of reach, so players never collide with it. */
function gable(material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape([
    new THREE.Vector2(-5.9, 0),
    new THREE.Vector2(5.9, 0),
    new THREE.Vector2(0, 3),
  ]);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 17.4, bevelEnabled: false });
  const roof = new THREE.Mesh(geometry.translate(0, 9.76, -8.7), material);
  roof.castShadow = true;
  roof.receiveShadow = true;
  return roof;
}

/** Glowing fireplaces on both sides of the chimney, on every floor. */
function fires(): THREE.Object3D[] {
  const glow = new THREE.MeshBasicMaterial({ color: 0xffa347 });
  return houseParts.chimney.flatMap(({ min }) => {
    const light = new THREE.PointLight(0xffb060, 18, 11);
    light.position.set(0, min.y + 2.4, 0);
    const openings = boxes([box(0, min.y + 0.15, 0, 0.9, 0.7, 1.62)], glow);
    openings.castShadow = false;
    return [light, openings];
  });
}
