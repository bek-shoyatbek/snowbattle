import { describe, expect, it } from 'vitest';
import { resultText } from './Scoreboard';

const score = (id: string, points: number) => ({
  id,
  bot: false,
  character: { coat: 0, hatColor: 0, hat: 0, skin: 0 },
  name: `Player ${id}`,
  points,
  knockouts: 0,
});

describe('resultText', () => {
  it('names the winner, a draw, or nobody', () => {
    expect(resultText([score('1', 30), score('2', 10)], '1')).toBe('You win!');
    expect(resultText([score('1', 30), score('2', 10)], '2')).toBe('Player 1 wins!');
    expect(resultText([score('1', 30), score('2', 30)], '1')).toContain('draw');
    expect(resultText([score('1', 0)], '1')).toBe('Nobody scored');
    expect(resultText([], '1')).toBe('Nobody scored');
  });
});
