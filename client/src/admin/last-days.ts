import type { Day } from '@snowbattle/shared';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The last `count` days up to today, oldest first. `numbers` is missing for days before counting started. */
export function lastDays(days: Day[], count: number, now: number): { day: string; numbers?: Day }[] {
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(now - (count - 1 - index) * DAY_MS).toISOString().slice(0, 10);
    const started = days[0] !== undefined && days[0].day <= day;
    const nobody = { day, players: 0, peak: 0, rooms: 0, matches: 0, playedMs: 0, awakeMs: 0, messages: 0 };
    return { day, numbers: days.find((one) => one.day === day) ?? (started ? nobody : undefined) };
  });
}
