import { LOOKS, type Character } from '@snowbattle/shared';
import * as THREE from 'three';
import { merged } from './maps/kit';

const TROUSERS = '#3d4a5c';
const BOOTS = '#5a3d2b';
const COLD_NOSE = new THREE.Color('#d9483b');
const GOLD = '#f5c542';
const GLASS = '#9fdcf2';
const SNOW = '#ffffff';

const HIP_HEIGHT = 0.5;
const HEAD_HEIGHT = 1.4;
/** The furthest a leg swings, in radians. More would put the feet outside the body box. */
const LEG_SWING = 0.35;
/** The head turns this much of the way up or down, which keeps the hat above the body. */
const HEAD_PITCH = 0.6;

export interface Figure {
  body: THREE.Group;
  /** `swing` goes from -1 to 1, and is 0 when standing still. */
  pose(pitch: number, swing: number): void;
}

/**
 * A child in a snowsuit, looking along -z with the feet at 0. Snowballs hit the box
 * from `bodyAt`, so every part stays inside it whichever way the figure turns.
 */
export function createFigure(character: Character): Figure {
  const coat = LOOKS.coat[character.coat]!;
  const hat = LOOKS.hatColor[character.hatColor]!;
  const skin = new THREE.Color(LOOKS.skin[character.skin]);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    flatShading: true,
  });
  const part = (...shapes: THREE.BufferGeometry[]) => merged(shapes, material);

  const torso = part(
    // Quilted, so the outline goes in and out.
    paint(
      lathe([[0, 0.42], [0.25, 0.44], [0.28, 0.53], [0.25, 0.62], [0.28, 0.72], [0.24, 0.81], [0.26, 0.91], [0.21, 1], [0.22, 1.08], [0.12, 1.18]]),
      coat,
    ),
    paint(limb([-0.2, 1.05, 0], [-0.265, 0.76, -0.05], 0.075), coat),
    paint(ball(0.08, -0.255, 0.66, -0.07), hat),
    // The right hand is up with a snowball, close to where throws start.
    paint(limb([0.2, 1.03, 0], [0.255, 0.96, -0.11], 0.075), coat),
    paint(limb([0.255, 0.96, -0.11], [0.225, 1.12, -0.17], 0.065), coat),
    paint(ball(0.075, 0.205, 1.2, -0.18), hat),
    paint(ball(0.08, 0.19, 1.3, -0.19), SNOW),
    paint(ring(0.14, 0.06).translate(0, 1.18, 0), hat),
    paint(new THREE.BoxGeometry(0.1, 0.26, 0.04).rotateX(0.3).translate(-0.08, 1.01, -0.225), hat),
  );

  const head = part(
    paint(ball(0.22, 0, 0, 0), skin),
    paint(ball(0.035, 0, -0.06, -0.215), skin.clone().lerp(COLD_NOSE, 0.35)),
    paint(new THREE.BoxGeometry(0.32, 0.13, 0.1).translate(0, 0.03, -0.16), hat),
    paint(new THREE.BoxGeometry(0.26, 0.08, 0.1).translate(0, 0.03, -0.175), GLASS),
    paint(new THREE.SphereGeometry(0.225, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1).translate(0, 0.08, 0), hat),
    ...HATS[LOOKS.hat[character.hat]!](hat),
  );
  head.position.y = HEAD_HEIGHT;

  const [left, right] = [-0.115, 0.115].map((x) => {
    const leg = part(
      paint(new THREE.CylinderGeometry(0.115, 0.09, 0.42, 8).translate(0, -0.17, 0), TROUSERS),
      paint(new THREE.BoxGeometry(0.13, 0.13, 0.2).translate(0, 0.065 - HIP_HEIGHT, -0.02), BOOTS),
    );
    leg.position.set(x, HIP_HEIGHT, 0);
    return leg;
  }) as [THREE.Mesh, THREE.Mesh];

  return {
    body: new THREE.Group().add(torso, head, left, right),
    pose(pitch, swing) {
      head.rotation.x = pitch * HEAD_PITCH;
      left.rotation.x = swing * LEG_SWING;
      right.rotation.x = -left.rotation.x;
    },
  };
}

/** What makes each hat different. They all sit on the same cap, around the middle of the head. */
const HATS: Record<(typeof LOOKS.hat)[number], (color: string) => THREE.BufferGeometry[]> = {
  bobble: () => [
    paint(ring(0.205, 0.04).translate(0, 0.11, 0), SNOW),
    paint(ball(0.07, 0, 0.325, 0), SNOW),
  ],
  ears: (color) => [
    paint(ring(0.205, 0.04).translate(0, 0.11, 0), color),
    ...[-0.14, 0.14].flatMap((x) => [
      paint(ball(0.08, x, 0.28, 0), color),
      paint(ball(0.05, x, 0.285, -0.045), new THREE.Color(color).multiplyScalar(0.45)),
    ]),
  ],
  flaps: (color) => [
    paint(ring(0.2, 0.05).translate(0, 0.1, 0), SNOW),
    paint(new THREE.BoxGeometry(0.2, 0.13, 0.05).translate(0, 0.19, -0.2), SNOW),
    paint(ball(0.04, 0, 0.32, 0), color),
    ...[-0.225, 0.225].flatMap((x) => [
      paint(new THREE.BoxGeometry(0.05, 0.24, 0.17).translate(x, -0.02, 0.02), color),
      paint(new THREE.BoxGeometry(0.055, 0.07, 0.175).translate(x, -0.14, 0.02), SNOW),
    ]),
  ],
  crown: () => [
    paint(ball(0.045, 0, 0.335, 0), GOLD),
    paint(new THREE.CylinderGeometry(0.235, 0.225, 0.11, 12, 1).translate(0, 0.14, 0), GOLD),
    ...Array.from({ length: 6 }, (_, i) => {
      const angle = ((i + 0.5) / 6) * Math.PI * 2;
      return paint(
        new THREE.ConeGeometry(0.07, 0.14, 4).translate(0.175 * Math.sin(angle), 0.235, 0.175 * Math.cos(angle)),
        GOLD,
      );
    }),
  ],
};

export function paint(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const { r, g, b } = new THREE.Color(color);
  const colors = Array.from({ length: geometry.getAttribute('position').count }, () => [r, g, b]);
  return geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors.flat(), 3));
}

function lathe(outline: [radius: number, y: number][]): THREE.BufferGeometry {
  return new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 12);
}

function ball(radius: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.SphereGeometry(radius, 10, 7).translate(x, y, z);
}

function ring(radius: number, thickness: number): THREE.BufferGeometry {
  return new THREE.TorusGeometry(radius, thickness, 6, 12).rotateX(Math.PI / 2);
}

function limb(from: [number, number, number], to: [number, number, number], radius: number): THREE.BufferGeometry {
  const [start, end] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const along = end.clone().sub(start);
  const turn = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    along.clone().normalize(),
  );
  const middle = start.add(end).multiplyScalar(0.5);
  return new THREE.CapsuleGeometry(radius, along.length(), 3, 8)
    .applyQuaternion(turn)
    .translate(middle.x, middle.y, middle.z);
}
