import { describe, expect, test } from 'bun:test';
import {
  formatCountNoun,
  formatUnavailableLine,
} from '../../../../../src/mods/simian-space/model/format/grammar.ts';

describe('formatCountNoun and formatUnavailableLine', () => {
  test('uses singular nouns for counts of one', () => {
    expect(formatCountNoun(0, 'system', 'systems')).toBe('0 systems');
    expect(formatCountNoun(1, 'system', 'systems')).toBe('1 system');
    expect(formatCountNoun(2, 'system', 'systems')).toBe('2 systems');
    expect(formatCountNoun(1, 'planet', 'planets')).toBe('1 planet');
    expect(formatCountNoun(3, 'planet', 'planets')).toBe('3 planets');
    expect(formatCountNoun(1, 'recorded card', 'recorded cards')).toBe('1 recorded card');
    expect(formatCountNoun(2, 'recorded card', 'recorded cards')).toBe('2 recorded cards');
  });

  test('collapses wholly absent measurement names into one availability line', () => {
    expect(formatUnavailableLine([])).toBeNull();
    expect(formatUnavailableLine(['GPU'])).toBe('Not reported: GPU');
    expect(formatUnavailableLine(['folder', 'branch'])).toBe('Not reported: folder, branch');
  });
});
