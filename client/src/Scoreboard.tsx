import { LOOKS, type Score, type ServerEvents } from '@snowbattle/shared';
import { Icon } from './Icon';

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

/** Who won, shown until everyone is back in the lobby. */
export function MatchResult({ match, playerId }: Props) {
  return (
    <div className="overlay" role="status">
      <h1>{resultText(match.scores, playerId)}</h1>
      <Scores scores={match.scores.slice(0, SHORT_LIST)} playerId={playerId} />
      <p className="with-icon" role="img" aria-label={`Back to the lobby in ${match.secondsLeft}`}>
        <Icon name="players" />
        {match.secondsLeft}
      </p>
    </div>
  );
}

/** `character` is missing for a moment during a deploy, when an older server still runs the room. */
function Scores({ scores, playerId }: { scores: Score[]; playerId: string }) {
  return (
    <ol className="scores">
      {scores.map(({ id, bot, character, name, points }) => (
        <li key={id} className={id === playerId ? 'you' : undefined}>
          <span className="coat" style={{ background: LOOKS.coat[character?.coat] }} />
          {bot && (
            <span role="img" aria-label="Bot">
              <Icon name="bot" />
            </span>
          )}
          <span className="name">{name}</span>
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
