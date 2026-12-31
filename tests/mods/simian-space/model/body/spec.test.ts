import { expect, test } from 'bun:test';
import {
  clampUnit,
  formatContextShare,
  orbitalPeriodMs,
} from '../../../../../src/mods/simian-space/model/body/spec.ts';

test('orbitalPeriodMs returns null for idle and not-reported, and speeds up with tokenRate', () => {
  expect(orbitalPeriodMs(null)).toBeNull();
  expect(orbitalPeriodMs(0)).toBeNull();
  expect(orbitalPeriodMs(-5)).toBeNull();

  const slow = orbitalPeriodMs(20);
  const mid = orbitalPeriodMs(80);
  const fast = orbitalPeriodMs(220);
  expect(slow ?? 0).toBeGreaterThan(mid ?? 0);
  expect(mid ?? 0).toBeGreaterThan(fast ?? 0);
  expect(fast ?? 0).toBeGreaterThanOrEqual(900);
});

test('format context and clamp outlying values', () => {
  expect(formatContextShare(null)).toBe('Not reported');
  expect(formatContextShare(0.45)).toBe('45%');
  expect(clampUnit(2, 0, 1)).toBe(1);
  expect(clampUnit(-1, 0, 1)).toBe(0);
});
