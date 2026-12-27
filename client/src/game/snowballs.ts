import { SNOWBALL, flySnowball, type GameMap, type ServerEvents, type Vec3 } from '@snowbattle/shared';
import * as THREE from 'three';

const PUFF_SECONDS = 0.4;
const PUFF_METRES = 0.7;
const PUFF_FLAKES = 24;

interface Puff {
  points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  age: number;
}

/** Draws the snowballs in the air and the puffs of snow where they land. */
export class Snowballs {
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.SphereGeometry(SNOWBALL.radius, 12, 8);
  private readonly material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  /** Reused for whichever snowballs are in the air. The spare ones are hidden. */
  private readonly meshes: THREE.Mesh[] = [];
  private puffs: Puff[] = [];
  private flying: ServerEvents['snapshot']['snowballs'] = [];
  private time = 0;

  constructor(private readonly map: GameMap) {}

  receive({ time, snowballs, splats }: ServerEvents['snapshot']): void {
    this.time = time;
    this.flying = snowballs;
    while (this.meshes.length < snowballs.length) {
      const mesh = new THREE.Mesh(this.geometry, this.material);
      mesh.castShadow = true;
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    for (const splat of splats) {
      const puff = { points: createPuff(splat), age: 0 };
      this.puffs.push(puff);
      this.group.add(puff.points);
    }
  }

  /** `serverTime` is the server clock right now. */
  update(serverTime: number, seconds: number): void {
    const sinceSnapshot = Math.max(0, serverTime - this.time) / 1000;
    this.meshes.forEach((mesh, i) => {
      const ball = this.flying[i];
      mesh.visible = ball !== undefined;
      if (ball) mesh.position.copy(flySnowball(ball, sinceSnapshot, this.map.solids).position);
    });

    this.puffs = this.puffs.filter((puff) => {
      puff.age += seconds;
      const share = puff.age / PUFF_SECONDS;
      puff.points.scale.setScalar(PUFF_METRES * share);
      puff.points.material.opacity = 1 - share;
      if (share < 1) return true;
      puff.points.removeFromParent();
      puff.points.geometry.dispose();
      puff.points.material.dispose();
      return false;
    });
  }
}

function createPuff(at: Vec3): Puff['points'] {
  const flakes = Array.from({ length: PUFF_FLAKES }, () =>
    new THREE.Vector3().randomDirection().multiplyScalar(0.4 + Math.random() * 0.6),
  );
  const points = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(flakes),
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.1, transparent: true }),
  );
  points.position.copy(at);
  return points;
}
