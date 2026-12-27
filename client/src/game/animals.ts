import type { GameMap } from '@snowbattle/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Birds and rabbits for every map. They are only in this browser, and no player can reach them. */
export interface Animals {
  group: THREE.Group;
  /** Moves the rabbits to the edge of `map`. */
  place(map: GameMap): void;
  update(seconds: number): void;
}

const BIRDS = 9;
const RABBITS = 8;
/** Rabbits stay this far outside the ground, between the fence and the first trees. */
const STRIP = { from: 0.3, to: 1.2 };
/** The snow out there is a little lower. */
const OUTSIDE_Y = -0.05;
const HOP = { speed: 2.6, length: 0.9, height: 0.28 };

interface Rabbit {
  x: number;
  z: number;
  toX: number;
  toZ: number;
  yaw: number;
  /** Seconds left to sit. */
  rest: number;
  hopped: number;
}

const between = (from: number, to: number) => from + Math.random() * (to - from);

export function createAnimals(): Animals {
  const birdMaterial = new THREE.MeshStandardMaterial({ color: 0x44525e, roughness: 1, side: THREE.DoubleSide });
  const birds = instanced(birdBody(), birdMaterial, BIRDS);
  const wings = instanced(wing(), birdMaterial, BIRDS * 2);
  const furs = instanced(rabbitShape(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), RABBITS);
  const group = new THREE.Group().add(birds, wings, furs);

  // High above the roofs, in wide circles around the middle.
  const flights = Array.from({ length: BIRDS }, (_, i) => ({
    x: between(-5, 5),
    z: between(-5, 5),
    radius: between(20, 32),
    y: between(12, 17),
    angle: between(0, 2 * Math.PI),
    direction: i % 2 ? 1 : -1,
    speed: between(4.5, 6.5),
    beat: between(0, 9),
  }));
  let rabbits: Rabbit[] = [];
  let edge = { x: 0, z: 0 };

  /** A place for rabbit `i`, which always stays on the same side of the map. */
  const spot = (i: number, near?: number) => {
    const out = between(STRIP.from, STRIP.to);
    const alongX = i % 2 === 0;
    const side = i % 4 < 2 ? 1 : -1;
    const half = alongX ? edge.x : edge.z;
    const along = near === undefined ? between(-half, half) : THREE.MathUtils.clamp(near + between(-6, 6), -half, half);
    return alongX ? { x: along, z: side * (edge.z + out) } : { x: side * (edge.x + out), z: along };
  };

  const pose = new THREE.Object3D();
  const flap = new THREE.Object3D();
  const matrix = new THREE.Matrix4();

  return {
    group,
    place(map) {
      const { x, z } = map.solids[0]!.max;
      edge = { x, z };
      rabbits = Array.from({ length: RABBITS }, (_, i) => {
        const at = spot(i);
        return { ...at, toX: at.x, toZ: at.z, yaw: between(0, 6), rest: between(0, 4), hopped: 0 };
      });
    },
    update(seconds) {
      flights.forEach((flight, i) => {
        flight.angle += (flight.direction * flight.speed * seconds) / flight.radius;
        flight.beat += seconds * 9;
        const { x, y, z, radius, angle, direction, beat } = flight;
        pose.position.set(x + Math.cos(angle) * radius, y + 0.4 * Math.sin(beat / 7), z + Math.sin(angle) * radius);
        // Along the circle, leaning into the turn.
        pose.rotation.set(0, direction > 0 ? Math.PI - angle : -angle, -direction * 0.25);
        pose.updateMatrix();
        birds.setMatrixAt(i, pose.matrix);
        // Some beats, then a glide.
        const lift = Math.sin(beat / 9) > 0.2 ? 0.15 : 0.6 * Math.sin(beat);
        for (const side of [1, -1]) {
          flap.rotation.z = side * lift;
          flap.scale.x = side;
          flap.updateMatrix();
          wings.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), matrix.multiplyMatrices(pose.matrix, flap.matrix));
        }
      });

      pose.rotation.set(0, 0, 0);
      rabbits.forEach((rabbit, i) => {
        const [dx, dz] = [rabbit.toX - rabbit.x, rabbit.toZ - rabbit.z];
        const left = Math.hypot(dx, dz);
        const step = Math.min(HOP.speed * seconds, left);
        if (rabbit.rest > 0) {
          rabbit.rest -= seconds;
        } else if (left > 0.01) {
          rabbit.x += (dx / left) * step;
          rabbit.z += (dz / left) * step;
          rabbit.yaw = Math.atan2(-dx, -dz);
          rabbit.hopped += step;
        } else {
          rabbit.rest = between(1, 6);
          rabbit.hopped = 0;
          const next = spot(i, i % 2 === 0 ? rabbit.x : rabbit.z);
          rabbit.toX = next.x;
          rabbit.toZ = next.z;
        }
        const up = Math.abs(Math.sin((rabbit.hopped / HOP.length) * Math.PI));
        pose.position.set(rabbit.x, OUTSIDE_Y + up * HOP.height, rabbit.z);
        pose.rotation.y = rabbit.yaw;
        pose.updateMatrix();
        furs.setMatrixAt(i, pose.matrix);
      });

      for (const mesh of [birds, wings, furs]) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  // They move, so where they were first says nothing about whether they are in view.
  mesh.frustumCulled = false;
  return mesh;
}

/** Looks along -z, like everything that moves here. */
function birdBody(): THREE.BufferGeometry {
  return mergeGeometries([
    new THREE.ConeGeometry(0.13, 0.8, 5).rotateX(-Math.PI / 2).translate(0, 0, -0.1),
    new THREE.ConeGeometry(0.16, 0.4, 3).rotateX(-Math.PI / 2).scale(1, 0.2, 1).translate(0, 0, 0.4),
  ]);
}

/** The wing on the +x side. */
function wing(): THREE.BufferGeometry {
  const shape = new THREE.Shape([
    new THREE.Vector2(0, 0.18),
    new THREE.Vector2(0.45, 0.2),
    new THREE.Vector2(0.95, -0.15),
    new THREE.Vector2(0.4, -0.12),
    new THREE.Vector2(0, -0.2),
  ]);
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

function rabbitShape(): THREE.BufferGeometry {
  const ball = (color: number, x: number, y: number, z: number, width: number, height: number, depth: number) => {
    const geometry = new THREE.SphereGeometry(0.5, 7, 6).scale(width, height, depth).translate(x, y, z);
    const { r, g, b } = new THREE.Color(color);
    const count = geometry.getAttribute('position').count;
    const colors = Float32Array.from({ length: count * 3 }, (_, i) => [r, g, b][i % 3]!);
    return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  };
  const [fur, light] = [0x9a8470, 0xf4efe8];
  return mergeGeometries([
    ball(fur, 0, 0.2, 0.05, 0.32, 0.38, 0.5),
    ball(fur, 0, 0.42, -0.22, 0.24, 0.24, 0.28),
    ball(fur, 0.06, 0.62, -0.18, 0.07, 0.34, 0.1),
    ball(fur, -0.06, 0.62, -0.18, 0.07, 0.34, 0.1),
    ball(light, 0, 0.24, 0.31, 0.15, 0.15, 0.13),
    ball(light, 0, 0.05, -0.12, 0.28, 0.1, 0.2),
  ]);
}
