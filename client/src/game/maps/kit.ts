import { box, type Box } from '@snowbattle/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SNOW = new THREE.Color(0xf2f8fc);
/** Textures repeat every this many metres. */
const TILE = 2;

export const snowMaterial = () =>
  new THREE.MeshStandardMaterial({ color: SNOW, roughness: 1, flatShading: true });

/** One mesh for many shapes, so they cost a single draw call. */
export function merged(geometries: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
  for (const geometry of geometries) geometry.dispose();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Draws boxes exactly where players collide with them. */
export function boxes(solids: readonly Box[], material: THREE.Material): THREE.Mesh {
  return merged(solids.map(boxGeometry), material);
}

function boxGeometry({ min, max }: Box): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z).translate(
    (min.x + max.x) / 2,
    (min.y + max.y) / 2,
    (min.z + max.z) / 2,
  );
  // Texture by position, so boards keep their size and line up between boxes.
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
    const u = Math.abs(normal!.getX(i)) > 0.5 ? z : x;
    const v = Math.abs(normal!.getY(i)) > 0.5 ? z : y;
    uv!.setXY(i, u / TILE, v / TILE);
  }
  return geometry;
}

/** A fir on each trunk. Players only collide with the trunk. */
export function trees(trunks: readonly Box[]): THREE.Object3D {
  const bark: THREE.BufferGeometry[] = [];
  const needles: THREE.BufferGeometry[] = [];
  const snow: THREE.BufferGeometry[] = [];

  trunks.forEach(({ min, max }, i) => {
    const x = (min.x + max.x) / 2;
    const z = (min.z + max.z) / 2;
    const width = (max.x - min.x) / 2;
    const size = 0.9 + 0.25 * noise(i);
    const turn = noise(i + 0.5) * Math.PI;
    bark.push(new THREE.CylinderGeometry(width * 0.6, width, 6, 7).translate(x, 3, z));
    for (const [radius, height, y] of [[2.3, 2.7, 2.7], [1.8, 2.4, 4.3], [1.2, 2.3, 5.8]] as const) {
      const [r, h] = [radius * size, height * size];
      needles.push(new THREE.ConeGeometry(r, h, 8).rotateY(turn).translate(x, y + h / 2, z));
      snow.push(
        new THREE.ConeGeometry(r * 0.62, h * 0.6, 8).rotateY(turn).translate(x, y + h * 0.72, z),
      );
    }
  });

  return new THREE.Group().add(
    merged(bark, new THREE.MeshStandardMaterial({ color: 0x5b4334, roughness: 1 })),
    merged(
      needles,
      new THREE.MeshStandardMaterial({ color: 0x2f6b57, roughness: 1, flatShading: true }),
    ),
    merged(snow, snowMaterial()),
  );
}

/** Shapes in one colour, with snow on every side that faces up. */
export function snowTopped(geometries: THREE.BufferGeometry[], color: number): THREE.Mesh {
  const base = new THREE.Color(color);
  const flat = geometries.map((source) => {
    const geometry = source.toNonIndexed();
    source.dispose();
    geometry.computeVertexNormals();
    const normal = geometry.getAttribute('normal');
    const colors = new Float32Array(normal.count * 3);
    for (let i = 0; i < normal.count; i++) {
      (normal.getY(i) > 0.6 ? SNOW : base).toArray(colors, i * 3);
    }
    return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  });
  return merged(flat, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
}

/** A rough boulder that fills the box. */
export function rock({ min, max }: Box): THREE.BufferGeometry {
  const size = new THREE.Vector3().subVectors(max as THREE.Vector3, min as THREE.Vector3);
  const geometry = new THREE.BoxGeometry(1, 1, 1, 3, 2, 3);
  const position = geometry.getAttribute('position');
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    // Corners are furthest out, so they are pulled in the most.
    const dent = noise(point.x * 7 + point.y * 13 + point.z * 29 + min.x) * 0.12;
    point.multiplyScalar(1.08 - 0.28 * Math.max(0, point.length() - 0.5) - dent);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  return geometry
    .scale(size.x, size.y, size.z)
    .translate(min.x + size.x / 2, min.y + size.y / 2, min.z + size.z / 2);
}

/** A fallen trunk along the longer side of the box. */
export function log({ min, max }: Box): THREE.BufferGeometry {
  const alongX = max.x - min.x > max.z - min.z;
  const length = alongX ? max.x - min.x : max.z - min.z;
  const radius = (max.y - min.y) / 2;
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 10);
  if (alongX) geometry.rotateZ(Math.PI / 2);
  else geometry.rotateX(Math.PI / 2);
  return geometry.translate((min.x + max.x) / 2, min.y + radius, (min.z + max.z) / 2);
}

const OUTER_TREES = 110;

/** Woods all around the ground, so its edge does not look like the end of the world. */
export function outerTrunks([ground]: readonly Box[]): Box[] {
  const { x, z } = ground!.max;
  return Array.from({ length: OUTER_TREES }, (_, i) => {
    const angle = (i / OUTER_TREES) * Math.PI * 2;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    // How far away the edge is in this direction, then a random distance further.
    const edge = Math.min(x / Math.abs(cos), z / Math.abs(sin));
    const reach = edge * (1.08 + 0.5 * noise(i));
    return box(cos * reach, 0, sin * reach, 0.7, 7, 0.7);
  });
}

/** A fence just outside the invisible border, which is 1 m inside the edge of the ground. */
export function fence([ground]: readonly Box[]): Box[] {
  const x = ground!.max.x - 0.7;
  const z = ground!.max.z - 0.7;
  const rails = [0.45, 0.95].flatMap((y) => [
    box(0, y, -z, 2 * x, 0.14, 0.1),
    box(0, y, z, 2 * x, 0.14, 0.1),
    box(-x, y, 0, 0.1, 0.14, 2 * z),
    box(x, y, 0, 0.1, 0.14, 2 * z),
  ]);
  const posts = Array.from({ length: 21 }, (_, i) => i / 10 - 1).flatMap((at) => [
    box(at * x, 0, -z, 0.18, 1.3, 0.18),
    box(at * x, 0, z, 0.18, 1.3, 0.18),
    box(-x, 0, at * z, 0.18, 1.3, 0.18),
    box(x, 0, at * z, 0.18, 1.3, 0.18),
  ]);
  return [...rails, ...posts];
}

/** The same "random" number from 0 to 1 for the same input. */
export function noise(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

const textures = new Map<string, THREE.Texture>();

/** Boards or bricks: rows across a square tile, split by joints. Kept for the next map. */
function rowsTexture(rows: number, joints: number): THREE.Texture {
  const key = `${rows},${joints}`;
  const existing = textures.get(key);
  if (existing) return existing;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const height = size / rows;
  const width = size / joints;
  for (let row = 0; row < rows; row++) {
    const shift = joints === 1 ? noise(row) * size : (row % 2) * (width / 2);
    for (let i = -1; i < joints; i++) {
      const joint = (i + joints) % joints;
      const light = 205 + 50 * noise(row * 31 + joint);
      context.fillStyle = `rgb(${light} ${light} ${light})`;
      context.fillRect(shift + i * width, row * height, width, height);
      context.fillStyle = 'rgb(120 120 120)';
      context.fillRect(shift + i * width, row * height, 2, height);
    }
    context.fillStyle = 'rgb(120 120 120)';
    context.fillRect(0, row * height, size, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  textures.set(key, texture);
  return texture;
}

const rowsMaterial = (color: number, rows: number, joints: number) =>
  new THREE.MeshStandardMaterial({ color, roughness: 1, map: rowsTexture(rows, joints) });

export const boards = (color: number) => rowsMaterial(color, 8, 1);
export const bricks = (color: number) => rowsMaterial(color, 12, 5);
export const snowBlocks = () => rowsMaterial(0xe3f0f8, 5, 3);
