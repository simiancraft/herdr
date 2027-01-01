import { describe, expect, test } from 'bun:test';
import {
  lastLoadText,
  loadCountText,
  memoryLeftText,
} from '../../../../../src/mods/simian-space/model/format/loads.ts';

const at = (day: number, hour: number, minute: number) =>
  new Date(2026, 0, day, hour, minute).getTime();
const now = at(20, 18, 54);

describe('loads card words', () => {
  test('the count names the first load since Herdr started its mods', () => {
    const record = { firstAtMs: at(20, 15, 10), lastAtMs: at(20, 18, 42) };
    expect(loadCountText({ ...record, count: 1 }, now)).toBe(
      'Loaded once since Herdr started its mods, at 15:10',
    );
    expect(loadCountText({ ...record, count: 4 }, now)).toBe(
      'Loaded 4 times since Herdr started its mods, first at 15:10',
    );
    expect(lastLoadText({ ...record, count: 4 }, now)).toBe('Last loaded at 18:42, 12m ago');
  });

  test('another day is named', () => {
    const record = { count: 2, firstAtMs: at(12, 9, 5), lastAtMs: at(19, 22, 15) };
    expect(loadCountText(record, now)).toBe(
      'Loaded 2 times since Herdr started its mods, first on Jan 12 at 09:05',
    );
    expect(lastLoadText(record, now)).toBe('Last loaded yesterday at 22:15, 20h 39m ago');
  });

  test('the memory left is a number only after a measurement', () => {
    const reading = { megabytes: 143, atLeast: false, atMs: at(20, 18, 52) };
    expect(memoryLeftText(null, now)).toBe('Script memory left: not measured');
    expect(memoryLeftText(reading, now)).toBe(
      'Script memory left: 143 MB for all mods of this window, measured at 18:52',
    );
    expect(memoryLeftText({ ...reading, megabytes: 512, atLeast: true }, now)).toContain(
      'at least 512 MB',
    );
    expect(memoryLeftText({ ...reading, megabytes: 0 }, now)).toContain('less than 1 MB');
  });
});
