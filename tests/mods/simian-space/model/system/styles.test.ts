import { describe, expect, test } from 'bun:test';
import {
  assignLineStyles,
  lineEmphasis,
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

  test('past eight planets the least active are faint, and the selected one is strong', () => {
    const planets = Array.from({ length: 10 }, (_unused, at) => ({ id: `p${at}`, activity: at }));
    const emphasis = lineEmphasis(planets, 'p0');
    expect(emphasis.get('p0')).toBe('strong');
    expect(emphasis.get('p1')).toBe('faint');
    expect(emphasis.get('p9')).toBe('normal');
  });
});
