import type { GameMap } from '@snowbattle/shared';
import * as THREE from 'three';
import { createAnimals } from './animals';

const SKY = 0xcfe6f3;
const FLAKES = 800;
const SNOW_AREA = 40;
const SNOW_HEIGHT = 16;
/** Size of the squares in which roofs stop the snow. */
const COVER_CELL = 0.5;
const COVER_CELLS = 200;

/** The sky, light, falling snow and animals that every map shares. */
export interface Winter {
  scene: THREE.Scene;
  /** Makes the snow stop at the roofs of `map`, so it does not fall indoors, and brings the animals there. */
  cover(map: GameMap): void;
  /** Moves the animals and the snow, keeping it and the sharpest shadows around `centre`. */
  update(seconds: number, centre: THREE.Vector3): void;
}

/** `shadowSize` is the width of the shadow texture in pixels. */
export function createWinter(shadowSize: number): Winter {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 30, 90);

  const sunOffset = new THREE.Vector3(18, 32, 14);
  const sun = new THREE.DirectionalLight(0xfff1dd, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -30;
  sun.shadow.camera.right = sun.shadow.camera.top = 30;
  sun.shadow.camera.far = 90;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xdff1ff, 0xa9c0cf, 2));

  const flakes = createFlakes();
  const animals = createAnimals();
  scene.add(flakes, animals.group);
  const cover = new Float32Array(COVER_CELLS ** 2);

  return {
    scene,
    cover(map) {
      animals.place(map);
      cover.fill(0);
      for (const { min, max } of map.solids) {
        for (let j = coverCell(min.z); j < coverCell(max.z); j++) {
          for (let i = coverCell(min.x); i < coverCell(max.x); i++) {
            const cell = j * COVER_CELLS + i;
            cover[cell] = Math.max(cover[cell]!, max.y);
          }
        }
      }
    },
    update(seconds, centre) {
      animals.update(seconds);
      flakes.position.set(centre.x, 0, centre.z);
      moveFlakes(flakes, seconds, cover);
      // Whole metres, so that shadow edges do not shimmer while walking.
      sun.target.position.copy(centre).round();
      sun.position.copy(sun.target.position).add(sunOffset);
    },
  };
}

/** Frees the GPU memory of everything inside `root`, and removes it. */
export function dispose(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
      object.geometry.dispose();
      for (const material of [object.material].flat()) material.dispose();
    } else if (object instanceof THREE.Light) {
      object.dispose();
    }
  });
  root.removeFromParent();
}

function createFlakes(): THREE.Points {
  const positions = new Float32Array(FLAKES * 3);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (Math.random() - 0.5) * SNOW_AREA;
    positions[i + 1] = Math.random() * SNOW_HEIGHT;
    positions[i + 2] = (Math.random() - 0.5) * SNOW_AREA;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const flakes = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.09 }),
  );
  flakes.frustumCulled = false;
  return flakes;
}

/** The square a coordinate is in. Everything outside the map counts as its edge. */
function coverCell(at: number): number {
  return Math.min(Math.max(Math.round(at / COVER_CELL + COVER_CELLS / 2), 0), COVER_CELLS - 1);
}

function moveFlakes(flakes: THREE.Points, seconds: number, cover: Float32Array): void {
  const position = flakes.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const row = coverCell(position.getZ(i) + flakes.position.z - COVER_CELL / 2);
    const column = coverCell(position.getX(i) + flakes.position.x - COVER_CELL / 2);
    const y = position.getY(i) - 1.5 * seconds;
    // Snow that lands starts again above, also when the player carries it under a roof.
    position.setY(i, y < cover[row * COVER_CELLS + column]! ? y + SNOW_HEIGHT : y);
  }
  position.needsUpdate = true;
}
