import { describe, expect, it } from 'vitest';
import { MAX_NAME_LENGTH, cleanName } from './name.js';

describe('cleanName', () => {
  it('keeps names in any script, on one short line', () => {
    expect(cleanName('  Snow \n Fox ')).toBe('Snow Fox');
    expect(cleanName('Ўткир ❄')).toBe('Ўткир ❄');
    expect(cleanName('❄😀'.repeat(20))).toBe('❄😀'.repeat(MAX_NAME_LENGTH / 2));
  });

  it('removes invisible characters', () => {
    expect(cleanName('\u202Eabc\u0000')).toBe('abc');
    expect(cleanName(' \u200B\u202E ')).toBe('');
  });
});
