import { describe, expect, test } from 'bun:test';
import { idPart } from '../../../../src/lib/simian-herdr-ui/behaviors/id-part.ts';

describe('idPart', () => {
  test('keeps letters, digits, hyphens, and underscores, and replaces every other character', () => {
    expect(idPart('Row-7_b')).toBe('Row-7_b');
    expect(idPart('a b/c.d:é')).toBe('a_b_c_d__');
    expect(idPart('')).toBe('');
  });

  test('gives the same answers after more keys than it remembers', () => {
    const before = idPart('first key');
    for (let i = 0; i < 5000; i += 1) expect(idPart(`key ${i}`)).toBe(`key_${i}`);
    expect(idPart('first key')).toBe(before);
  });
});
