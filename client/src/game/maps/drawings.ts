import type { Box } from '@snowbattle/shared';
import * as THREE from 'three';
import { merged, noise } from './kit';

const INK = '#33475a';
const [RED, GREEN, BLUE, YELLOW, ORANGE, BROWN, GREY, PINK, WHITE] = [
  '#c8574a', '#4f8a66', '#5f93bd', '#e8bc55', '#d98a4e', '#8c6547', '#b9c3cb', '#e0a0a0', '#ffffff',
];

/** A path on a 100 by 100 grid, its colour, and the colour of its line. */
type Stroke = [path: string, fill?: string, line?: string];

/**
 * What is painted on the walls. Nothing here is shaped like a player, and the colours are
 * softer than the coats, so nobody throws at a wall or overlooks someone in front of it.
 */
const DRAWINGS: Stroke[][] = [
  // Fir
  [
    ['M46 78h8v14h-8z', BROWN],
    ['M50 44L78 80H22z', GREEN],
    ['M50 26L72 56H28z', GREEN],
    ['M50 8L66 34H34z', GREEN],
    ['M40 66a4 4 0 1 0 .1 0zM60 64a4 4 0 1 0 .1 0zM51 42a4 4 0 1 0 .1 0z', YELLOW],
  ],
  // Snowflake
  [
    [
      'M50 10V90M15 30L85 70M15 70L85 30M40 18l10 9 10-9M40 82l10-9 10 9M73 75l-3-13 13-5M27 75l3-13-13-5M73 25l-3 13 13 5M27 25l3 13-13 5',
      undefined,
      BLUE,
    ],
  ],
  // Rabbit
  [
    ['M40 44C24 24 26 6 35 7s14 18 12 34zM60 44C76 24 74 6 65 7s-14 18-12 34z', GREY],
    ['M50 38a27 25 0 1 0 .1 0z', GREY],
    ['M45 67h10l-5 5z', PINK],
    ['M50 72v5M40 57v3M60 57v3M34 70l-14-3M34 75l-14 3M66 70l14-3M66 75l14 3'],
  ],
  // Fox
  [
    ['M18 14L38 32H62L82 14L85 52L50 88L15 52z', ORANGE],
    ['M15 52L50 88L42 62zM85 52L50 88L58 62z', WHITE],
    ['M44 80h12l-6 8z', INK],
    ['M36 48v4M64 48v4'],
  ],
  // Bullfinch
  [
    ['M42 74v14M54 74v14'],
    ['M18 52C18 30 40 22 56 30C70 36 76 48 92 46C84 66 66 78 46 76C28 74 18 66 18 52z', BLUE],
    ['M19 57C24 50 36 50 42 58S52 72 46 76C30 74 20 68 19 57z', RED],
    ['M19 44L6 51L18 57z', YELLOW],
    ['M46 46C58 42 70 48 74 58C60 64 48 60 46 46z', GREY],
    ['M30 41v3'],
  ],
  // Sun
  [
    ['M50 6v13M50 81v13M6 50h13M81 50h13M19 19l9 9M72 72l9 9M81 19l-9 9M28 72l-9 9', undefined, ORANGE],
    ['M50 28a22 22 0 1 0 .1 0z', YELLOW],
    ['M42 46v3M58 46v3M41 57c5 6 13 6 18 0'],
  ],
  // Mountains
  [
    ['M44 82L70 38L95 82z', BLUE],
    ['M5 82L36 20L67 82z', BLUE],
    ['M36 20L47 42L40 38L35 45L30 38L25 42zM70 38L79 54L73 51L68 56L61 53z', WHITE],
  ],
  // Cabin
  [
    ['M66 22h9v20h-9z', GREY],
    ['M22 48h56v38H22z', BROWN],
    ['M12 52L50 18L88 52z', RED],
    ['M44 62h13v24H44z', YELLOW],
    ['M28 60h10v10H28zM63 60h10v10H63z', WHITE],
  ],
  // Hot chocolate
  [
    ['M68 46h8a8 8 0 0 1 8 8v6a8 8 0 0 1-8 8h-8'],
    ['M22 38H68V76a10 10 0 0 1-10 10H32a10 10 0 0 1-10-10z', RED],
    ['M45 72L34 60a6 6 0 0 1 11-6a6 6 0 0 1 11 6z', WHITE],
    ['M34 30c-5-6 5-10 0-18M46 30c-5-6 5-10 0-18M58 30c-5-6 5-10 0-18'],
  ],
  // Star
  [
    ['M50 8L61 37L92 39L68 59L76 89L50 72L24 89L32 59L8 39L39 37z', YELLOW],
    ['M43 50v3M57 50v3M43 60c4 4 10 4 14 0'],
  ],
  // Mitten
  [
    ['M36 60L18 48a8 8 0 0 1 9-13L38 42z', GREEN],
    ['M34 68V32a19 19 0 0 1 38 0V68z', GREEN],
    ['M29 68h48v17H29z', WHITE],
    ['M53 30v18M45 35l16 8M61 35l-16 8', undefined, WHITE],
  ],
  // Sledge
  [
    ['M26 54v24M62 54v24'],
    ['M8 78H70C92 78 94 54 78 52', undefined, RED],
    ['M10 46h66v9H10z', BROWN],
    ['M78 50C90 44 84 30 94 24', undefined, YELLOW],
  ],
];

const COLUMNS = 4;
const ROWS = Math.ceil(DRAWINGS.length / COLUMNS);
const CELL_PIXELS = 256;

let texture: THREE.Texture | undefined;

/** All drawings next to each other, so that a whole map needs one draw call. Kept for the next map. */
function sheet(): THREE.Texture {
  if (texture) return texture;
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * CELL_PIXELS;
  canvas.height = ROWS * CELL_PIXELS;
  const context = canvas.getContext('2d')!;
  context.lineJoin = context.lineCap = 'round';
  DRAWINGS.forEach((strokes, i) => {
    const scale = CELL_PIXELS / 100;
    context.setTransform(scale, 0, 0, scale, (i % COLUMNS) * CELL_PIXELS, Math.floor(i / COLUMNS) * CELL_PIXELS);
    // A white edge around everything first, so it shows on dark walls too.
    context.strokeStyle = WHITE;
    context.lineWidth = 9;
    for (const [path] of strokes) context.stroke(new Path2D(path));
    for (const [path, fill, line = INK] of strokes) {
      const shape = new Path2D(path);
      if (fill) {
        context.fillStyle = fill;
        context.fill(shape);
      }
      context.strokeStyle = line;
      context.lineWidth = line === INK ? 3 : 5;
      context.stroke(shape);
    }
  });
  texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export interface Spot {
  /** Middle of the drawing, on the face of the wall. */
  x: number;
  y: number;
  z: number;
  /** Which way it faces, as a turn from +z. */
  turn: number;
  size: number;
}

const LARGEST = 1.9;
const SMALLEST = 0.8;
/** The middle of a drawing on a high wall, about where players look. */
const EYE_LEVEL = 1.6;
/** Long walls get one drawing for each this many metres. */
const EVERY = 3.5;
/** Nothing solid may be this close in front of a drawing. */
const CLEAR = 0.5;
/** The share of the free places that stays empty. */
const EMPTY = 0.25;

/** Finds places on the upright faces of `walls` that nothing in `solids` stands in front of. */
export function placeDrawings(walls: readonly Box[], solids: readonly Box[]): Spot[] {
  const spots: Spot[] = [];
  let place = 0;
  for (const { min, max } of walls) {
    const height = max.y - min.y;
    const y = min.y + Math.min(height / 2, EYE_LEVEL);
    for (const [outX, outZ] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
      const [from, to] = outX ? [min.z, max.z] : [min.x, max.x];
      const count = Math.max(1, Math.floor((to - from) / EVERY));
      const size = Math.min(LARGEST, height * 0.75, (to - from) / count - 0.3);
      if (size < SMALLEST) continue;
      for (let i = 0; i < count; i++) {
        const along = from + ((i + 0.5) * (to - from)) / count;
        const x = outX > 0 ? max.x : outX < 0 ? min.x : along;
        const z = outZ > 0 ? max.z : outZ < 0 ? min.z : along;
        const inTheWay = solids.some(
          (solid) =>
            Math.abs(y - (solid.min.y + solid.max.y) / 2) < (size + solid.max.y - solid.min.y) / 2 &&
            overlaps(x, outX, size, solid.min.x, solid.max.x) &&
            overlaps(z, outZ, size, solid.min.z, solid.max.z),
        );
        if (!inTheWay && noise(place++) >= EMPTY) spots.push({ x, y, z, turn: Math.atan2(outX, outZ), size });
      }
    }
  }
  return spots;
}

/** Whether the space in front of a drawing touches a solid along x or z. `out` is 0 along the wall. */
function overlaps(at: number, out: number, size: number, min: number, max: number): boolean {
  const [a, b] = out ? [at + out * 0.01, at + out * CLEAR] : [at - size / 2, at + size / 2];
  return Math.max(a, b) > min && Math.min(a, b) < max;
}

/** Paints the walls. It is only for looks, so players don't collide with it. */
export function drawings(walls: readonly Box[], solids: readonly Box[]): THREE.Mesh {
  const planes = placeDrawings(walls, solids).map(({ x, y, z, turn, size }, i) => {
    const plane = new THREE.PlaneGeometry(size, size);
    // Steps of 5 use all of them before one comes back, and mix up neighbours.
    const drawing = (i * 5) % DRAWINGS.length;
    const uv = plane.getAttribute('uv');
    for (let corner = 0; corner < uv.count; corner++) {
      uv.setXY(
        corner,
        ((drawing % COLUMNS) + uv.getX(corner)) / COLUMNS,
        1 - (Math.floor(drawing / COLUMNS) + 1 - uv.getY(corner)) / ROWS,
      );
    }
    // Just in front of the wall
    return plane.translate(0, 0, 0.012).rotateY(turn).translate(x, y, z);
  });
  const material = new THREE.MeshStandardMaterial({
    map: sheet(),
    roughness: 1,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = merged(planes, material);
  mesh.castShadow = false;
  return mesh;
}
