import { PLAYER, ROOM } from '@snowbattle/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { OUTFITS, createFigure } from './figure';

describe('createFigure', () => {
  // A circle as wide as the body box fits in it however the figure turns.
  it.each([[0, 0], [Math.PI / 2, 1], [-Math.PI / 2, -1]])(
    'fills the body box without leaving it, looking %d and swinging %d',
    (pitch, swing) => {
      const { body, pose } = createFigure(1);
      pose(pitch, swing);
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
      expect(widest).toBeLessThanOrEqual(PLAYER.width / 2 + 0.005);
      expect(widest).toBeGreaterThan(PLAYER.width / 2 - 0.05);
      expect(top).toBeLessThanOrEqual(PLAYER.height);
      expect(bottom).toBeGreaterThan(-0.02);
      if (pitch === 0) expect(top).toBeGreaterThan(PLAYER.height - 0.05);
    },
  );

  it('has a different coat for everyone in a full room', () => {
    expect(new Set(OUTFITS.map(({ coat }) => coat)).size).toBeGreaterThanOrEqual(ROOM.maxPlayers);
  });

  it('still draws players of an older server, which sends no number', () => {
    expect(() => createFigure(undefined as unknown as number)).not.toThrow();
  });
});
