import type { GameMap } from '@snowbattle/shared';
import * as THREE from 'three';

/** Draws exactly what players collide with: snow on flat ground, wood elsewhere. */
export function buildPlainMap(map: GameMap): THREE.Object3D {
  const group = new THREE.Group();
  const snow = new THREE.MeshStandardMaterial({ color: 0xf2f8fc, roughness: 1 });
  const wood = new THREE.MeshStandardMaterial({ color: 0xb58d68, roughness: 1 });
  const edge = new THREE.LineBasicMaterial({ color: 0x6d5139 });

  for (const { min, max } of map.solids) {
    const size = new THREE.Vector3(max.x - min.x, max.y - min.y, max.z - min.z);
    const geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
    const isGround = max.y <= 0;
    const mesh = new THREE.Mesh(geometry, isGround ? snow : wood);
    mesh.position.set(min.x + size.x / 2, min.y + size.y / 2, min.z + size.z / 2);
    mesh.castShadow = !isGround;
    mesh.receiveShadow = true;
    if (!isGround) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edge));
    group.add(mesh);
  }
  return group;
}
