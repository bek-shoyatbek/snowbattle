import type { Score, ServerEvents } from '@snowbattle/shared';
import { playerColor } from './game/other-players';

const SHORT_LIST = 5;

interface Props {
  match: ServerEvents['match'];
  playerId: string;
}

/** The time left and the best players, shown during a match. */
export function Scoreboard({ match, playerId }: Props) {
  const { secondsLeft, scores } = match;
  const time = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;
  const shown = scores.filter(({ id }, place) => place < SHORT_LIST || id === playerId);
  return (
    <div className="scoreboard">
      <p className="time">{time}</p>
      <Scores scores={shown} playerId={playerId} />
    </div>
  );
}

/** Who won, shown between two matches. */
export function MatchResult({ match, playerId }: Props) {
  return (
    <div className="overlay" role="status">
      <h1>{resultText(match.scores, playerId)}</h1>
      <Scores scores={match.scores.slice(0, SHORT_LIST)} playerId={playerId} />
      <p>Next match in {match.secondsLeft}</p>
    </div>
  );
}

function Scores({ scores, playerId }: { scores: Score[]; playerId: string }) {
  return (
    <ol className="scores">
      {scores.map(({ id, name, points }) => (
        <li key={id} className={id === playerId ? 'you' : undefined}>
          <span className="coat" style={{ background: playerColor(id) }} />
          <span>{id === playerId ? 'You' : name}</span>
          <span className="points">{points}</span>
        </li>
      ))}
    </ol>
  );
}

/** `scores` has the best player first. */
export function resultText(scores: Score[], playerId: string): string {
  const [best, second] = scores;
  if (!best || best.points === 0) return 'Nobody scored';
  if (second?.points === best.points) return 'It’s a draw!';
  return best.id === playerId ? 'You win!' : `${best.name} wins!`;
}
