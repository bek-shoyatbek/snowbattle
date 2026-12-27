import { LOOKS, PLAYER } from '@snowbattle/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createFigure } from './figure';

describe('createFigure', () => {
  // A circle as wide as the body box fits in it however the figure turns.
  const poses = [0, 1].flatMap((crouch) => [[0, 0, crouch], [Math.PI / 2, 1, crouch], [-Math.PI / 2, -1, crouch]] as const);
  it.each(LOOKS.hat.flatMap((name, hat) => poses.map(([pitch, swing, crouch]) => ({ name, hat, pitch, swing, crouch }))))(
    'fills the body box without leaving it, with $name, looking $pitch, swinging $swing and crouching $crouch',
    ({ hat, pitch, swing, crouch }) => {
      const { body, pose } = createFigure({ coat: 0, hatColor: 0, hat, skin: 0 });
      pose(pitch, swing, crouch);
      body.updateMatrixWorld(true);
      let widest = 0;
      let top = 0;
      let bottom = 0;
      const point = new THREE.Vector3();
      body.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        const position = part.geometry.getAttribute('position');
        for (let i = 0; i < position.count; i++) {
          point.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld);
          widest = Math.max(widest, Math.hypot(point.x, point.z));
          top = Math.max(top, point.y);
          bottom = Math.min(bottom, point.y);
        }
      });
      const height = crouch ? PLAYER.crouchHeight : PLAYER.height;
      expect(widest).toBeLessThanOrEqual(PLAYER.width / 2 + 0.005);
      expect(widest).toBeGreaterThan(PLAYER.width / 2 - 0.05);
      expect(top).toBeLessThanOrEqual(height);
      expect(bottom).toBeGreaterThan(-0.02);
      if (pitch === 0) expect(top).toBeGreaterThan(height - 0.05);
    },
  );
});
