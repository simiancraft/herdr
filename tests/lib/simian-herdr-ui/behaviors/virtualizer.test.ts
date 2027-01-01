import { describe, expect, test } from 'bun:test';
import {
  computeVirtualWindow,
  scrollOffsetForIndex,
} from '../../../../src/lib/simian-herdr-ui/behaviors/virtualizer.ts';

describe('behaviors/virtualizer', () => {
  test('computes fixed and variable virtualized ranges and reveal scroll offsets', () => {
    const empty = computeVirtualWindow({
      count: 0,
      itemSizes: 32,
      scrollTop: 0,
      viewportHeight: 120,
    });
    expect(empty.start).toBe(0);
    expect(empty.end).toBe(0);

    const fixed = computeVirtualWindow({
      count: 100,
      itemSizes: 30,
      scrollTop: 300,
      viewportHeight: 90,
      overscan: 1,
    });
    expect(fixed.totalSize).toBe(3000);
    expect(fixed.start).toBe(9);
    expect(fixed.end).toBe(14);
    expect(fixed.offsetStart).toBe(270);

    expect(scrollOffsetForIndex(fixed, 20, 300, 90)).toBe(540);
    expect(scrollOffsetForIndex(fixed, 2, 300, 90)).toBe(60);
  });
});
