import { FREE_PER_DAY, type Day } from '@snowbattle/shared';
import { useState } from 'react';
import { lastDays } from './last-days';

const DAYS = 30;
const HOUR_MS = 60 * 60 * 1000;

const hours = (ms: number) => Math.round(ms / HOUR_MS * 10) / 10;

const NUMBERS: { label: string; of(day: Day): number }[] = [
  { label: 'Players', of: ({ players }) => players },
  { label: 'Most at once', of: ({ peak }) => peak },
  { label: 'New rooms', of: ({ rooms }) => rooms },
  { label: 'Matches', of: ({ matches }) => matches },
  { label: 'Hours played', of: ({ playedMs }) => hours(playedMs) },
];

/** Days are in UTC, so they must not move to the day before when shown. */
const dayName = (day: string) =>
  new Date(day).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** The daily numbers. Pointing at a day in one chart shows its numbers in all of them. */
export function Analytics({ days, now }: { days: Day[]; now: number }) {
  const [pointed, setPointed] = useState<string>();
  const last = lastDays(days, DAYS, now);
  const today = last.at(-1)!;
  const shown = last.find(({ day }) => day === pointed) ?? today;
  return (
    <>
      <section>
        <h2>Free limit used today</h2>
        <div className="card">
          <Meter label="Messages" used={today.numbers?.messages ?? 0} of={FREE_PER_DAY.messages} />
          <Meter label="Match time" used={today.numbers?.awakeMs ?? 0} of={FREE_PER_DAY.awakeMs} />
          <small>
            Estimate, without other projects on the same Cloudflare account. Starts again at{' '}
            {new Date(new Date(now).setUTCHours(24, 0, 0, 0)).toLocaleTimeString('en-GB', { timeStyle: 'short' })}.
          </small>
        </div>
      </section>
      <section>
        <h2>{shown === today ? 'Today' : dayName(shown.day)}</h2>
        <div className="charts" onPointerLeave={() => setPointed(undefined)}>
          {NUMBERS.map(({ label, of }) => {
            const most = Math.max(1, ...last.map(({ numbers }) => (numbers ? of(numbers) : 0)));
            return (
              <figure key={label} className="card">
                <figcaption>
                  {label}
                  <strong>{shown.numbers ? of(shown.numbers) : '–'}</strong>
                </figcaption>
                {/* The table below has the same numbers for keyboards and screen readers. */}
                <div className="columns" aria-hidden="true">
                  {last.map(({ day, numbers }) => (
                    <div key={day} className={day === shown.day ? 'shown' : ''} onPointerEnter={() => setPointed(day)}>
                      <i style={{ height: `${numbers ? (of(numbers) / most) * 100 : 0}%` }} />
                    </div>
                  ))}
                </div>
                <div className="ends" aria-hidden="true">
                  <span>{dayName(last[0]!.day)}</span>
                  <span>Today</span>
                </div>
              </figure>
            );
          })}
        </div>
        <details className="card">
          <summary>All days</summary>
          <table>
            <thead>
              <tr>
                <th>Day (UTC)</th>
                {NUMBERS.map(({ label }) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {last.toReversed().map(
                ({ day, numbers }) =>
                  numbers && (
                    <tr key={day}>
                      <th>{dayName(day)}</th>
                      {NUMBERS.map(({ label, of }) => (
                        <td key={label}>{of(numbers)}</td>
                      ))}
                    </tr>
                  ),
              )}
            </tbody>
          </table>
        </details>
      </section>
    </>
  );
}

function Meter({ label, used, of }: { label: string; used: number; of: number }) {
  const percent = Math.round((used / of) * 100);
  return (
    <label className="limit">
      {label}
      <meter min={0} max={100} low={75} high={90} optimum={0} value={percent} />
      <strong>{percent}%</strong>
    </label>
  );
}
