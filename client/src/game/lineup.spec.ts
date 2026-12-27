import { PLAYER, ROOM } from '@snowbattle/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FIELD_OF_VIEW, LOOK_DOWN, arrange } from './lineup';

describe('arrange', () => {
  it.each([['wide', 16 / 9], ['phone held sideways', 2.2], ['phone held upright', 0.46]])(
    'shows every player whole on a %s screen',
    (_, aspect) => {
      for (let count = 1; count <= ROOM.maxPlayers; count++) {
        const { spots, distance, height } = arrange(count, aspect);
        const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, aspect, 0.1, 100);
        camera.position.set(0, height, -distance);
        camera.lookAt(0, height - LOOK_DOWN, 0);
        camera.updateMatrixWorld();
        expect(spots).toHaveLength(count);
        for (const [x, y, z] of spots) {
          for (const side of [-PLAYER.width / 2, PLAYER.width / 2]) {
            for (const up of [0, PLAYER.height]) {
              const seen = new THREE.Vector3(x + side, y + up, z).project(camera);
              expect(Math.abs(seen.x)).toBeLessThan(1);
              expect(Math.abs(seen.y)).toBeLessThan(0.8);
            }
          }
        }
      }
    },
  );
});
