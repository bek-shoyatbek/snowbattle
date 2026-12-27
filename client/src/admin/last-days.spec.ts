import type { Day } from '@snowbattle/shared';
import { expect, it } from 'vitest';
import { lastDays } from './last-days';

it('fills in days without players, but not those before counting started', () => {
  const day = (day: string, players: number): Day => ({
    day, players, peak: 1, rooms: 1, matches: 1, playedMs: 1, awakeMs: 1, messages: 1,
  });
  const days = [day('2026-12-30', 3), day('2027-01-01', 5)];
  const last = lastDays(days, 5, Date.UTC(2027, 0, 2, 0, 30));
  expect(last.map((one) => [one.day, one.numbers?.players])).toEqual([
    ['2026-12-29', undefined],
    ['2026-12-30', 3],
    ['2026-12-31', 0],
    ['2027-01-01', 5],
    ['2027-01-02', 0],
  ]);
  expect(lastDays([], 1, 0)[0]!.numbers).toBeUndefined();
});
