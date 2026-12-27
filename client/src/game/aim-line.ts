import { SNOWBALL, flySnowball, throwSnowball, type Box, type GameMap, type Vec3 } from '@snowbattle/shared';
import * as THREE from 'three';

const SECONDS_PER_DOT = 0.05;
const MAX_DOTS = 60;
/** The first dots are too close to the eyes to be useful. */
const HIDDEN_DOTS = 2;
const DOT_PIXELS = 6;
/** Orange stands out from snow, sky and trees alike. */
const COLOR = 0xff8a00;
const ON_TARGET_COLOR = 0xe0001b;

/** Snowballs fly through branches, so branches must not hide the line either. */
const ON_TOP = { depthTest: false, transparent: true, fog: false };

/** Dots along the way a snowball thrown now would fly, and a ball where it lands. */
export class AimLine {
  readonly group = new THREE.Group();
  private readonly positions = new THREE.BufferAttribute(new Float32Array(MAX_DOTS * 3), 3);
  private readonly dots = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', this.positions),
    new THREE.PointsMaterial({ size: DOT_PIXELS, sizeAttenuation: false, ...ON_TOP }),
  );
  private readonly end = new THREE.Mesh(
    new THREE.SphereGeometry(SNOWBALL.radius, 16, 12),
    new THREE.MeshBasicMaterial({ opacity: 0.7, ...ON_TOP }),
  );

  constructor(private readonly map: GameMap) {
    this.dots.frustumCulled = false;
    this.group.add(this.dots, this.end);
  }

  /** `bodies` are the other players. The line changes colour when it reaches one. */
  update(feet: Vec3, yaw: number, pitch: number, bodies: readonly Box[]): void {
    const boxes = [...this.map.solids, ...bodies];
    let ball: ReturnType<typeof flySnowball> = throwSnowball(feet, yaw, pitch);
    let count = 0;
    while (count < MAX_DOTS && !ball.hit) {
      ball = flySnowball(ball, SECONDS_PER_DOT, boxes);
      const { x, y, z } = ball.position;
      this.positions.setXYZ(count++, x, y, z);
    }
    this.positions.needsUpdate = true;
    this.dots.geometry.setDrawRange(HIDDEN_DOTS, Math.max(0, count - HIDDEN_DOTS));

    this.end.visible = ball.hit !== undefined;
    this.end.position.copy(ball.position);
    const onTarget = ball.hit !== undefined && bodies.includes(ball.hit);
    // Bigger when far away, so it stays easy to see, and bigger still on a player.
    const size = Math.max(1, this.end.position.distanceTo(feet) / 10);
    this.end.scale.setScalar(onTarget ? size * 1.8 : size);

    const color = onTarget ? ON_TARGET_COLOR : COLOR;
    this.dots.material.color.set(color);
    this.end.material.color.set(color);
  }
}
