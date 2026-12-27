import { PLAYER, bodyAt, type Box, type OtherPlayer, type ServerEvents } from '@snowbattle/shared';
import * as THREE from 'three';
import { wrapAngle } from './controls';
import { dispose } from './scene';

/**
 * Others are drawn slightly in the past, so there are normally two known
 * positions to move between.
 */
const DELAY_MS = 100;
const COLORS = ['#d9483b', '#2f7dc4', '#e0a021', '#7a52b3', '#2e9a6b', '#d3629a'];

/** The colour of a player's coat, for CSS and three.js. */
export function playerColor(id: string): string {
  return COLORS[parseInt(id.slice(0, 4), 16) % COLORS.length]!;
}

interface Sample extends OtherPlayer {
  time: number;
}

interface Figure {
  body: THREE.Object3D;
  head: THREE.Object3D;
  samples: Sample[];
}

/** Draws the other players and moves them smoothly between server updates. */
export class OtherPlayers {
  readonly group = new THREE.Group();
  private readonly figures = new Map<string, Figure>();
  /** Server clock minus browser clock, averaged over recent updates. */
  private clockOffset?: number;

  receive({ time, others }: ServerEvents['snapshot'], now: number): void {
    const offset = time - now;
    this.clockOffset = this.clockOffset === undefined
      ? offset
      : this.clockOffset + (offset - this.clockOffset) * 0.1;

    const present = new Set(others.map(({ id }) => id));
    for (const [id, { body }] of this.figures) {
      if (present.has(id)) continue;
      dispose(body);
      this.figures.delete(id);
    }
    for (const other of others) {
      let figure = this.figures.get(other.id);
      if (!figure) {
        figure = { ...createFigure(other.id), samples: [] };
        this.figures.set(other.id, figure);
        this.group.add(figure.body);
      }
      figure.samples.push({ ...other, time });
    }
  }

  /** The space each player takes up where they are drawn. */
  bodies(): Box[] {
    return [...this.figures.values()].map(({ body }) => bodyAt(body.position));
  }

  /** The server clock at `now` on the browser clock. */
  serverTime(now: number): number {
    return now + (this.clockOffset ?? 0);
  }

  update(now: number): void {
    const time = this.serverTime(now) - DELAY_MS;

    for (const { body, head, samples } of this.figures.values()) {
      while (samples.length > 2 && samples[1]!.time <= time) samples.shift();
      const from = samples[0]!;
      const to = samples[1] ?? from;
      const share =
        to === from ? 0 : THREE.MathUtils.clamp((time - from.time) / (to.time - from.time), 0, 1);

      body.position.lerpVectors(
        new THREE.Vector3().copy(from.position),
        new THREE.Vector3().copy(to.position),
        share,
      );
      body.rotation.y = from.yaw + wrapAngle(to.yaw - from.yaw) * share;
      head.rotation.x = THREE.MathUtils.lerp(from.pitch, to.pitch, share);
    }
  }
}

/** A simple stand-in: a coloured body and a head that shows where they look. */
function createFigure(id: string): Omit<Figure, 'samples'> {
  const coat = new THREE.MeshStandardMaterial({ color: playerColor(id), roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0c8a4, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x22303a, roughness: 0.5 });

  const radius = PLAYER.width / 2 - 0.05;
  const torsoHeight = 1.42;
  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(radius, torsoHeight - 2 * radius, 6, 16),
    coat,
  );
  torso.position.y = torsoHeight / 2;

  const head = new THREE.Group();
  head.position.y = PLAYER.eyeHeight - 0.05;
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 14), skin);
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.1), dark);
  goggles.position.set(0, 0.04, -0.17);
  head.add(face, goggles);

  const body = new THREE.Group();
  body.add(torso, head);
  body.traverse((part) => {
    part.castShadow = true;
  });
  return { body, head };
}
