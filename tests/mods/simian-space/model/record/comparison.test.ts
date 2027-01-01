import { describe, expect, test } from 'bun:test';
import {
  medianOf,
  medianResets,
  type Others,
} from '../../../../../src/mods/simian-space/model/record/comparison.ts';
import type { ResetRate } from '../../../../../src/mods/simian-space/model/record/context-record.ts';
import {
  describeOtherResets,
  describeResetFinding,
} from '../../../../../src/mods/simian-space/model/record/words.ts';
import { HOUR_MS } from '../../../../../src/mods/simian-space/model/system/day.ts';

const rate = (count: number, hours: number | null): ResetRate => ({
  count,
  atLeast: false,
  everyMs: hours === null ? null : hours * HOUR_MS,
});
const others = (
  values: readonly ResetRate[],
  count = values.length,
  reading = 0,
): Others<ResetRate> => ({ values, count, reading });

describe('model/record/comparison', () => {
  test('the median is the middle value, or lies between the two middle ones', () => {
    expect(medianOf([])).toBeNull();
    expect(medianOf([5])).toBe(5);
    expect(medianOf([9, 1, 500])).toBe(9);
    expect(medianOf([4, 1, 3, 2])).toBe(2.5);
  });

  test('an agent without a rate counts as reset less often than all with one', () => {
    expect(medianResets([rate(0, null), rate(8, 2), rate(6, 3)])).toEqual({
      kind: 'every',
      everyMs: 3 * HOUR_MS,
    });
    expect(medianResets([rate(0, null), rate(1, null), rate(6, 3)])).toEqual({ kind: 'few' });
    expect(medianResets([rate(0, null), rate(6, 3)])).toEqual({ kind: 'few' });
    expect(medianResets([rate(0, null), rate(0, null)])).toEqual({ kind: 'none' });
    expect(medianResets([])).toBeNull();
  });

  test('the words always say how many others there are, and when there is none', () => {
    const said = describeOtherResets;
    expect(said(others([rate(9, 3.1), rate(9, 3.1)]))).toBe(
      'Median of 2 others: about every 3.1 h',
    );
    expect(said(others([rate(9, 3.1)]))).toBe('1 other, too few to compare with');
    expect(said(others([rate(9, 3), rate(9, 3)], 6))).toBe(
      'Median of 2 of 6 others: about every 3 h',
    );
    expect(said(others([rate(0, null), rate(0, null)]))).toBe('Median of 2 others: no reset');
    expect(said(others([rate(0, null), rate(1, null)]))).toBe(
      'Median of 2 others: fewer than 2 resets',
    );
    expect(said(others([], 0))).toBe('No others to compare with');
    expect(said(others([], 5, 2))).toBe('Reading the records of 2 others');
    expect(said(others([], 1))).toBe('1 other, no record to compare with');
  });

  const finding = (own: number, theirs: readonly number[], count = theirs.length): string =>
    describeResetFinding(
      rate(106, own),
      others(
        theirs.map((hours) => rate(9, hours)),
        count,
      ),
    ).finding;

  test('an agent reset more often than the others is so many times as often as they are', () => {
    const own = rate(106, 34 / 60);
    const said = describeResetFinding(
      own,
      others([rate(9, 5), rate(9, 6.4)]),
      ' in the whole session',
    );
    expect(said).toEqual({
      finding: 'Reset about every 34 min, about 10 times as often as 2 others',
      rest: '106 resets in the whole session',
      tip: 'Median of 2 others: about every 5.7 h',
    });
    expect(finding(3, [6, 6])).toEndWith(', about twice as often as 2 others');
    expect(finding(4, [6, 6, 6], 5)).toEndWith(', about 1.5 times as often as 3 of 5 others');
  });

  test('an agent reset less often never reads as more often: the others stand first', () => {
    expect(finding(6.2, [3.1, 3.1])).toBe('Reset about every 6.2 h, 2 others about twice as often');
    expect(finding(30, [3, 3, 3])).toEndWith(', 3 others about 10 times as often');
  });

  test('a small difference, either way, is about as often', () => {
    for (const own of [3.3, 4, 4.9])
      expect(finding(own, [4, 4])).toEndWith(', about as often as 2 others');
    expect(finding(3.1, [4, 4])).toEndWith(', about 1.3 times as often as 2 others');
    expect(finding(5.1, [4, 4])).toEndWith(', 2 others about 1.3 times as often');
  });

  test('nothing is compared with fewer than two others, or without a rate on either side', () => {
    const said = (own: ResetRate, theirs: Others<ResetRate>) => describeResetFinding(own, theirs);
    expect(said(rate(9, 2), others([rate(9, 4)]))).toEqual({
      finding: 'Reset about every 2 h, 9 resets',
      rest: '1 other, too few to compare with',
      tip: null,
    });
    expect(said(rate(9, 2), others([rate(9, 4)], 6)).rest).toBe(
      '1 of 6 others, too few to compare with',
    );
    expect(said(rate(9, 2), others([])).rest).toBe('No others to compare with');
    expect(said(rate(1, null), others([rate(9, 4), rate(9, 4)]))).toEqual({
      finding: '1 reset, no rate yet',
      rest: 'Median of 2 others: about every 4 h',
      tip: null,
    });
    expect(said(rate(9, 2), others([rate(0, null), rate(1, null)]))).toEqual({
      finding: 'Reset about every 2 h, 9 resets',
      rest: 'Median of 2 others: fewer than 2 resets',
      tip: null,
    });
  });
});
