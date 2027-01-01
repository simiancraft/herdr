import { describe, expect, test } from 'bun:test';
import { rateLine } from '../../../../../src/mods/simian-space/model/format/usage.ts';
import type { Body, TokenRates } from '../../../../../src/mods/simian-space/model/types.ts';

const WIDE = 40;
const NARROW = 21;

function line(rates: Partial<TokenRates> | null, chars: number): string {
  const whole = { readPerMin: 0, readCachedPerMin: null, writtenPerMin: 0, rateCovered: true };
  const body = { rates: rates === null ? undefined : { ...whole, ...rates } };
  return rateLine(body as unknown as Body, chars);
}

describe('model/format/usage rateLine', () => {
  const known = { readPerMin: 57_600, writtenPerMin: 1240 };

  test('says everything where it fits, and the short form always keeps both numbers', () => {
    expect(line(known, WIDE)).toBe('Read 57.6k · Written 1.2k / min');
    expect(line(known, 30)).toBe('Read 57k · Written 1.2k / min');
    expect(line(known, 24)).toBe('Read 57k · Written 1.2k');
    expect(line(known, NARROW)).toBe('In 57k · Out 1.2k');
    const most = { readPerMin: 999_900, writtenPerMin: 999_900, rateCovered: false };
    expect(line(most, WIDE).length).toBeLessThanOrEqual(WIDE);
    expect(line(most, NARROW).length).toBeLessThanOrEqual(NARROW);
  });

  test('names the tokens when nothing is known, and the one part that is not', () => {
    expect(line(null, WIDE)).toBe('Tokens not reported');
    expect(line({ readPerMin: null, writtenPerMin: null }, NARROW)).toBe('Tokens not reported');
    expect(line({ ...known, writtenPerMin: null }, NARROW)).toBe('In 57k · Out unknown');
  });

  test('keeps a zero that was seen, and marks a lower bound that says something', () => {
    expect(line({}, WIDE)).toBe('Read 0 · Written 0 / min');
    expect(line({ ...known, rateCovered: false }, NARROW)).toBe('In ≥57k · Out ≥1.2k');
    expect(line({ ...known, writtenPerMin: 0, rateCovered: false }, NARROW)).toBe(
      'In ≥57k · Out unknown',
    );
  });
});
