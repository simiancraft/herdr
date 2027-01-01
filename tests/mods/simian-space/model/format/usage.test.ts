import { describe, expect, test } from 'bun:test';
import {
  rateLine,
  rateWords,
  usageSummary,
  usageText,
} from '../../../../../src/mods/simian-space/model/format/usage.ts';
import type { Body, TokenRates } from '../../../../../src/mods/simian-space/model/types.ts';

const WIDE = 40;
const NARROW = 21;

type Reported = Partial<TokenRates> | null;

// Nobody is meant by `null`; an empty object is an agent whose record was read and has a zero.
function agent(rates: Reported): Body {
  const whole = { readPerMin: 0, readCachedPerMin: null, writtenPerMin: 0, rateCovered: true };
  const body = { contextUsed: null, rates: rates === null ? undefined : { ...whole, ...rates } };
  return body as unknown as Body;
}

const line = (rates: Reported, chars: number): string => rateLine(agent(rates), chars);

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

describe('model/format/usage rateWords', () => {
  const together = (...rates: readonly Reported[]) =>
    rateWords(usageSummary(rates.map(agent)).rates);
  const busy = { readPerMin: 3000, writtenPerMin: 200 };

  test('all reported: the sum, and a zero where nothing was used', () => {
    expect(together({}, {}, {})).toBe('Read 0 · Written 0 / min');
    expect(together(busy, {}, busy)).toBe('Read 6k · Written 400 / min');
  });

  test('none reported: says so, without a unit', () => {
    expect(together(null, null)).toBe('Tokens not reported');
    expect(together()).toBe('Tokens not reported');
    // A zero of a record that was read only in part says nothing.
    expect(together({ rateCovered: false }, null)).toBe('Tokens not reported');
  });

  test('some reported: what was seen is a lower bound, zero included', () => {
    expect(together({}, null)).toBe('Read ≥0 · Written ≥0 / min');
    expect(together(busy, null, {})).toBe('Read ≥3k · Written ≥200 / min');
    expect(together(busy, { ...busy, rateCovered: false })).toBe('Read ≥6k · Written ≥400 / min');
    expect(together(busy, { rateCovered: false })).toBe('Read ≥3k · Written ≥200 / min');
    expect(together(busy, { ...busy, readPerMin: null })).toBe('Read ≥3k · Written 400 / min');
    expect(together({ ...busy, readPerMin: null }, null)).toBe('Read unknown · Written ≥200 / min');
  });

  test('a lower bound has its reason, and nothing else has one', () => {
    const why = (...rates: readonly Reported[]) => usageSummary(rates.map(agent)).boundReason;
    const cut = { ...busy, rateCovered: false };
    expect(why({}, null, null)).toBe('2 of 3 agents did not report.');
    expect(why(busy, cut)).toBe('The record of 1 agent was read only in part.');
    expect(why(cut, cut, null)).toBe(
      '1 of 3 agents did not report. The records of 2 agents were read only in part.',
    );
    for (const rates of [[busy, {}], [null, null], []]) expect(why(...rates)).toBeNull();
  });

  test('one agent has the same words on its card and in its tooltip', () => {
    for (const rates of [{}, busy, { ...busy, rateCovered: false }, null, { writtenPerMin: null }])
      expect(usageText(agent(rates)).summary).toBe(together(rates));
    expect(usageText(agent({ writtenPerMin: null })).tip).toContain(
      'New unknown · From cache unknown',
    );
    expect(usageText(agent(null)).tip).toBe('Context not reported\nTokens not reported');
  });

  test('the line of a card is the longest form that fits, and the tooltip stays whole', () => {
    for (const rates of [{}, busy, { ...busy, rateCovered: false }, null])
      for (const chars of [WIDE, 30, 24, NARROW, undefined]) {
        const { line: words, tip } = usageText(agent(rates), chars);
        expect(words).toBe(line(rates, chars ?? Number.POSITIVE_INFINITY));
        expect(tip).toBe(usageText(agent(rates)).tip);
      }
  });
});
