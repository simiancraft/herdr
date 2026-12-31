import { expect, test } from 'bun:test';
import {
  coverageOf,
  coveredMs,
} from '../../../../../src/mods/simian-space/model/activity/coverage.ts';

const spans = [
  { startMs: 1_000, endMs: 2_000 },
  { startMs: 5_000, endMs: 6_000 },
];

test('measures only the observed part of a window', () => {
  expect(coveredMs(spans, 0, 10_000)).toBe(2_000);
  expect(coveredMs(spans, 1_500, 5_500)).toBe(1_000);
  expect(coveredMs(spans, 2_000, 5_000)).toBe(0);
  expect(coveredMs([], 0, 10_000)).toBe(0);
});

test('nothing observed is none and never a share of zero', () => {
  expect(coverageOf(0, 10_000)).toEqual({ coverage: 'none' });
  expect(coverageOf(5, 0)).toEqual({ coverage: 'none' });
  expect(coverageOf(2_500, 10_000)).toEqual({ coverage: 'part', observedShare: 0.25 });
  expect(coverageOf(10_000, 10_000)).toEqual({ coverage: 'full' });
});
