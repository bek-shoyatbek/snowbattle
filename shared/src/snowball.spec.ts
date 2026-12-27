import { describe, expect, it } from 'vitest';
import { box } from './map.js';
import { SNOWBALL, SNOWBALL_KINDS, flySnowball, isClear, levelFor, throwSnowball } from './snowball.js';

const FEET = { x: 0, y: 0, z: 0 };
const STANDING = { position: FEET, crouching: false };

describe('snowballs', () => {
  it('fly where the player looks and drop on the way', () => {
    const ball = throwSnowball(STANDING, 0, 0);
    const later = flySnowball(ball, 0.5, []);
    expect(later.position.z).toBeCloseTo(-SNOWBALL.speed / 2);
    expect(later.position.x).toBeCloseTo(ball.position.x);
    expect(later.position.y).toBeLessThan(ball.position.y);
    expect(flySnowball(throwSnowball(STANDING, Math.PI / 2, 0), 0.5, []).position.x).toBeLessThan(-10);
    expect(flySnowball(throwSnowball(STANDING, 0, 1), 0.1, []).position.y).toBeGreaterThan(2);
  });

  it('take the same path in one step or many', () => {
    let ball = throwSnowball(STANDING, 0.3, 0.4);
    const once = flySnowball(ball, 0.5, []);
    for (let i = 0; i < 10; i++) ball = flySnowball(ball, 0.05, []);
    expect(ball.position.y).toBeCloseTo(once.position.y);
    expect(ball.position.z).toBeCloseTo(once.position.z);
  });

  it('stop at the nearest box, even a thin one', () => {
    const near = box(0, 0, -3, 4, 4, 0.05);
    const far = box(0, 0, -6, 4, 4, 1);
    const landed = flySnowball(throwSnowball(STANDING, 0, 0), 0.5, [far, near]);
    expect(landed.hit).toBe(near);
    expect(landed.position.z).toBeCloseTo(-3 + 0.025 + SNOWBALL.radius);
    expect(flySnowball(landed, 0.1, [far, near]).position.z).toBeCloseTo(landed.position.z);
  });

  it('fly past boxes beside and behind them', () => {
    const boxes = [box(2, 0, -3, 1, 4, 1), box(0, 0, 3, 4, 4, 1)];
    expect(flySnowball(throwSnowball(STANDING, 0, 0), 0.5, boxes).hit).toBeUndefined();
  });
});

describe('snowball kinds', () => {
  it('start with a plain snowball and get better at the hits they ask for', () => {
    expect(levelFor(0)).toBe(0);
    SNOWBALL_KINDS.forEach(({ fromHits }, level) => {
      expect(levelFor(fromHits)).toBe(level);
      if (level > 0) expect(levelFor(fromHits - 1)).toBe(level - 1);
    });
    expect(levelFor(1000)).toBe(SNOWBALL_KINDS.length - 1);
  });

  it('do not reach through walls', () => {
    const wall = box(0, 0, -3, 4, 4, 0.1);
    const beside = { x: 0, y: 1, z: -3 + 0.05 + SNOWBALL.radius };
    expect(isClear(beside, FEET, [wall])).toBe(true);
    expect(isClear(beside, { x: 1, y: 1, z: -4 }, [wall])).toBe(false);
  });
});
