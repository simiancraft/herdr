import { describe, expect, test } from 'bun:test';
import {
  assignLineStyles,
  prominentLines,
} from '../../../../../src/mods/simian-space/model/system/styles.ts';

const PALETTE = ['#111111', '#999999', '#ee0000'] as const;

describe('model/system/styles', () => {
  test('a planet takes its own color where free, else the next free one, and keeps it', () => {
    const first = assignLineStyles(
      new Map(),
      [
        { id: 'a', own: '#ee0000' },
        { id: 'b', own: '#ee0505' },
      ],
      PALETTE,
    );
    expect(first.get('a')?.color).toBe('#ee0000');
    expect(first.get('b')?.color).toBe('#111111');
    expect(first.get('a')?.mark).not.toBe(first.get('b')?.mark);
    const later = assignLineStyles(
      first,
      [
        { id: 'b', own: '#ee0505' },
        { id: 'c', own: null },
      ],
      PALETTE,
    );
    expect(later.get('b')).toEqual(first.get('b'));
    expect(later.get('c')?.mark).not.toBe(later.get('b')?.mark);
  });

  const line = (id: string, ...ys: (number | null)[]) => ({
    id,
    points: ys.map((y, x) => ({ x, y })),
  });
  const ten = Array.from({ length: 10 }, (_unused, at) => line(`l${at}`, 1, at));

  test('up to eight lines all stand out; of more, the first four of the ranking', () => {
    expect(prominentLines([], ten.slice(0, 8))).toHaveLength(8);
    expect(prominentLines([], ten)).toEqual(['l9', 'l8', 'l7', 'l6']);
    // A late start does not hide the one that is highest now; the day decides among equals.
    const day = [line('late', null, 9), line('long', 50, 2), line('longer', 60, 2)];
    const none = Array.from({ length: 7 }, (_unused, at) => line(`n${at}`, null, 0));
    expect(prominentLines([], [...none, ...day])).toEqual(['late', 'longer', 'long']);
  });

  test('the lines that stand out stay while they have a line, and a freed place is filled', () => {
    const before = prominentLines([], ten);
    const later = ten.map(({ id }, at) => line(id, 1, 10 - at));
    expect(prominentLines(before, later)).toEqual(before);
    const without = later.filter(({ id }) => id !== 'l8');
    expect(prominentLines(before, without)).toEqual(['l9', 'l7', 'l6', 'l0']);
  });
});
