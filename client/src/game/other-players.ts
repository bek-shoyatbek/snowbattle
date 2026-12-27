import { PLAYER, type Character, type OtherPlayer, type ServerEvents, type Vec3 } from '@snowbattle/shared';
import * as THREE from 'three';
import { wrapAngle } from './controls';
import { createFigure, paint, type Figure } from './figure';
import { merged } from './maps/kit';
import { dispose } from './scene';
import { STRIDE } from './walker';

/**
 * Others are drawn slightly in the past, so there are normally two known
 * positions to move between.
 */
const DELAY_MS = 100;

interface Sample extends OtherPlayer {
  time: number;
}

interface Other extends Figure {
  /** The character it was made from, to see when that changes. */
  look: string;
  samples: Sample[];
  /** Shown while the player burns. */
  flames: THREE.Mesh;
  /** Metres walked, for the legs. */
  walked: number;
  /** From 0 when standing still to 1 when running. */
  pace: number;
  /** From 0 when standing to 1 when sitting. */
  crouch: number;
}

/** Draws the other players and moves them smoothly between server updates. */
export class OtherPlayers {
  readonly group = new THREE.Group();
  private readonly figures = new Map<string, Other>();
  private readonly characters = new Map<string, Character>();
  /** Server clock minus browser clock, averaged over recent updates. */
  private clockOffset?: number;
  private updatedAt = 0;

  /** Takes over how everyone looks. */
  dress({ scores }: ServerEvents['match']): void {
    this.characters.clear();
    for (const { id, character } of scores) this.characters.set(id, character);
  }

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
      const character = this.characters.get(other.id);
      const look = JSON.stringify(character);
      if (character && figure?.look !== look) {
        const before = figure;
        const { samples, walked, pace, crouch } = before ?? { samples: [], walked: 0, pace: 0, crouch: 0 };
        figure = { ...createFigure(character), look, flames: createFlames(), samples, walked, pace, crouch };
        figure.body.add(figure.flames);
        if (before) {
          figure.body.position.copy(before.body.position);
          dispose(before.body);
        }
        this.figures.set(other.id, figure);
        this.group.add(figure.body);
      }
      // Someone new is drawn from the first `match` on, which comes right after the first snapshot.
      if (!figure) continue;
      figure.samples.push({ ...other, time });
    }
  }

  /** The server clock at `now` on the browser clock. */
  serverTime(now: number): number {
    return now + (this.clockOffset ?? 0);
  }

  /** `eye` is where the camera is. */
  update(now: number, eye: Vec3): void {
    const time = this.serverTime(now) - DELAY_MS;
    const seconds = Math.max(now - this.updatedAt, 1) / 1000;
    this.updatedAt = now;

    for (const figure of this.figures.values()) {
      const { body, samples } = figure;
      const { x, z } = body.position;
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
      figure.crouch = THREE.MathUtils.damp(figure.crouch, to.crouching ? 1 : 0, 18, seconds);
      figure.flames.visible = to.burning;
      figure.flames.scale.y = (1 + 0.25 * Math.sin(now / 40)) * (1 - figure.crouch / 3);

      body.rotation.y = from.yaw + wrapAngle(to.yaw - from.yaw) * share;

      // Players can walk through each other, and the inside of a hat would block the view.
      body.visible =
        Math.hypot(body.position.x - eye.x, body.position.z - eye.z) > PLAYER.width / 2 + 0.05 ||
        Math.abs(body.position.y + PLAYER.height / 2 - eye.y) > PLAYER.height / 2 + 0.05;

      const moved = Math.hypot(body.position.x - x, body.position.z - z);
      figure.walked += moved;
      const pace = Math.min(moved / seconds / PLAYER.runSpeed, 1);
      figure.pace = THREE.MathUtils.damp(figure.pace, pace, 12, seconds);
      figure.pose(
        THREE.MathUtils.lerp(from.pitch, to.pitch, share),
        Math.sin((figure.walked / STRIDE) * Math.PI) * figure.pace,
        figure.crouch,
      );
    }
  }
}

/** A ring of flames around the feet, up to the shoulders, so the coat still shows who it is. */
function createFlames(): THREE.Mesh {
  const flames = Array.from({ length: 7 }, (_, i) => {
    const angle = (i / 7) * Math.PI * 2;
    const height = i % 2 ? 0.7 : 1.1;
    return paint(
      new THREE.ConeGeometry(0.13, height, 6).translate(0.36 * Math.cos(angle), height / 2, 0.36 * Math.sin(angle)),
      i % 2 ? '#ffd34d' : '#ff7a1a',
    );
  });
  const mesh = merged(flames, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
  mesh.castShadow = mesh.receiveShadow = false;
  return mesh;
}
