import { describe, expect, it } from 'vitest';
import { CHAT, ChatLimit, cleanChat } from './chat.js';

describe('cleanChat', () => {
  it('keeps text in any script and emojis, on one short line', () => {
    expect(cleanChat('  good \n game ')).toBe('good game');
    expect(cleanChat('Салом, ўртоқ! 🤦‍♂️❤️‍🔥')).toBe('Салом, ўртоқ! 🤦‍♂️❤️‍🔥');
    expect([...cleanChat('😀'.repeat(300))]).toHaveLength(CHAT.maxLength);
  });

  it('removes invisible characters, and messages made only of them', () => {
    expect(cleanChat('\u202Eabc\u0000')).toBe('abc');
    expect(cleanChat(' \u200B\u202E ')).toBe('');
    expect(cleanChat('\u200D \u200C')).toBe('');
  });
});

describe('ChatLimit', () => {
  it('allows a few messages at once, and more after a while', () => {
    const limit = new ChatLimit();
    for (let i = 0; i < CHAT.burst; i++) expect(limit.allow(i)).toBe(true);
    expect(limit.allow(100)).toBe(false);
    // A refused message doesn't make the wait longer.
    expect(limit.allow(CHAT.burstMs)).toBe(true);
    expect(limit.allow(CHAT.burstMs)).toBe(false);
  });
});
