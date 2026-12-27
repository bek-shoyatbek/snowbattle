import { describe, expect, it } from 'vitest';
import { stickKeys } from './touch';

describe('stickKeys', () => {
  it('ignores a thumb that has barely moved', () => {
    expect(stickKeys(0, 0)).toEqual([]);
    expect(stickKeys(6, -6)).toEqual([]);
  });

  it('turns the thumb into the nearest of eight directions', () => {
    expect(stickKeys(0, -40)).toEqual(['KeyW']);
    expect(stickKeys(10, -40)).toEqual(['KeyW']);
    expect(stickKeys(30, -30)).toEqual(['KeyW', 'KeyD']);
    expect(stickKeys(40, 5)).toEqual(['KeyD']);
    expect(stickKeys(-30, 30)).toEqual(['KeyA', 'KeyS']);
  });
});
