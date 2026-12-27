import {
  SNOWBALL,
  SNOWBALL_KINDS,
  flySnowball,
  type GameMap,
  type ServerEvents,
  type Splat,
} from '@snowbattle/shared';
import * as THREE from 'three';
import { paint } from './figure';
import { merged } from './maps/kit';
import { dispose } from './scene';

const PUFF_SECONDS = 0.4;
const PUFF_METRES = 0.7;
const PUFF_FLAKES = 24;

type Kind = (typeof SNOWBALL_KINDS)[number];

interface Puff {
  /** Grows from nothing to `metres`. */
  object: THREE.Object3D;
  materials: THREE.Material[];
  metres: number;
  age: number;
}

/** How each kind looks, flying towards -z, and the colour of its puff. */
const LOOKS: Record<Kind['id'], { create(): THREE.Mesh; puff: number }> = {
  snowball: {
    create: () =>
      new THREE.Mesh(
        new THREE.SphereGeometry(SNOWBALL.radius, 12, 8),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }),
      ),
    puff: 0xffffff,
  },
  rock: {
    create: () =>
      new THREE.Mesh(
        new THREE.IcosahedronGeometry(SNOWBALL.radius * 1.2),
        new THREE.MeshStandardMaterial({ color: 0x6f7880, roughness: 1, flatShading: true }),
      ),
    puff: 0x8a939b,
  },
  fire: {
    create: () =>
      merged(
        [
          paint(new THREE.SphereGeometry(SNOWBALL.radius, 12, 8), '#ffe27a'),
          paint(new THREE.ConeGeometry(0.13, 0.6, 8).rotateX(Math.PI / 2).translate(0, 0, 0.3), '#ff7a1a'),
        ],
        new THREE.MeshBasicMaterial({ vertexColors: true }),
      ),
    puff: 0xff7a1a,
  },
  bomb: {
    create: () =>
      merged(
        [
          paint(new THREE.SphereGeometry(SNOWBALL.radius * 1.3, 12, 8), '#22262c'),
          paint(new THREE.CylinderGeometry(0.02, 0.02, 0.12).translate(0, 0.17, 0), '#c9b48a'),
          paint(new THREE.SphereGeometry(0.045, 6, 4).translate(0, 0.25, 0), '#ff7a1a'),
        ],
        new THREE.MeshBasicMaterial({ vertexColors: true }),
      ),
    puff: 0xff9a2e,
  },
};

/** An older server sends no level, as a deploy puts the page online first. */
const kindOf = (level: number) => SNOWBALL_KINDS[level] ?? SNOWBALL_KINDS[0]!;

/** Draws the snowballs in the air and the puffs where they land. */
export class Snowballs {
  readonly group = new THREE.Group();
  /** Reused for whichever snowballs of each kind are in the air. The spare ones are hidden. */
  private readonly meshes = new Map<Kind, THREE.Mesh[]>();
  private puffs: Puff[] = [];
  private flying: ServerEvents['snapshot']['snowballs'] = [];
  private time = 0;

  constructor(private readonly map: GameMap) {}

  receive({ time, snowballs, splats }: ServerEvents['snapshot']): void {
    this.time = time;
    this.flying = snowballs;
    for (const splat of splats) {
      const puff = createPuff(splat);
      this.puffs.push(puff);
      this.group.add(puff.object);
    }
  }

  /** `serverTime` is the server clock right now. */
  update(serverTime: number, seconds: number): void {
    const sinceSnapshot = Math.max(0, serverTime - this.time) / 1000;
    const used = new Map<Kind, number>();
    for (const ball of this.flying) {
      const kind = kindOf(ball.level);
      const index = used.get(kind) ?? 0;
      used.set(kind, index + 1);
      const mesh = this.meshFor(kind, index);
      const { position, velocity } = flySnowball(ball, sinceSnapshot, this.map.solids);
      mesh.position.copy(position);
      // The other end of what `lookAt` turns to the target is the front.
      mesh.lookAt(position.x - velocity.x, position.y - velocity.y, position.z - velocity.z);
    }
    for (const [kind, meshes] of this.meshes) {
      meshes.forEach((mesh, index) => (mesh.visible = index < (used.get(kind) ?? 0)));
    }

    this.puffs = this.puffs.filter((puff) => {
      puff.age += seconds;
      const share = puff.age / PUFF_SECONDS;
      puff.object.scale.setScalar(puff.metres * share);
      for (const material of puff.materials) material.opacity = 1 - share;
      if (share < 1) return true;
      dispose(puff.object);
      return false;
    });
  }

  private meshFor(kind: Kind, index: number): THREE.Mesh {
    const meshes = this.meshes.get(kind) ?? [];
    this.meshes.set(kind, meshes);
    let mesh = meshes[index];
    if (!mesh) {
      mesh = meshes[0]?.clone() ?? LOOKS[kind.id].create();
      mesh.castShadow = true;
      meshes.push(mesh);
      this.group.add(mesh);
    }
    return mesh;
  }
}

function createPuff({ level, ...at }: Splat): Puff {
  const { id, blast } = kindOf(level);
  const color = LOOKS[id].puff;
  const flakes = Array.from({ length: blast ? PUFF_FLAKES * 4 : PUFF_FLAKES }, () =>
    new THREE.Vector3().randomDirection().multiplyScalar(0.4 + Math.random() * 0.6),
  );
  const points = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(flakes),
    new THREE.PointsMaterial({ color, size: blast ? 0.35 : 0.1, transparent: true }),
  );
  const materials: THREE.Material[] = [points.material];
  if (blast) {
    // Shows how far the bomb reaches.
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    points.add(ball);
    materials.push(ball.material);
  }
  points.position.copy(at as THREE.Vector3);
  return { object: points, materials, metres: blast || PUFF_METRES, age: 0 };
}
