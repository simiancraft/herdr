import { describe, expect, test } from 'bun:test';
import {
  finishedHours,
  hourOf,
  hourPlaceAt,
  hourPlaces,
} from '../../../../../src/mods/simian-space/model/record/hours.ts';
import { HOUR_MS } from '../../../../../src/mods/simian-space/model/system/day.ts';

const DAY = Date.UTC(2026, 0, 15);
const at = (hours: number): number => DAY + hours * HOUR_MS;

describe('model/record/hours', () => {
  test('an hour holds its first moment and not its last, and stands at its middle', () => {
    expect(hourOf(at(3))).toEqual({ fromMs: at(3), toMs: at(4), x: at(3.5) });
    expect(hourOf(at(4) - 1)).toEqual(hourOf(at(3)));
  });

  test('only hours that are over count, the first also when the record began inside it', () => {
    expect(finishedHours(at(1.5), at(4.2)).map(({ fromMs }) => fromMs)).toEqual([1, 2, 3].map(at));
    expect(finishedHours(at(1.5), at(4))).toHaveLength(3);
    expect(finishedHours(at(1.2), at(1.9))).toEqual([]);
  });

  test('every hour of a stretch has one place, inside the stretch and inside that hour', () => {
    for (const [from, to] of [
      [1, 4],
      [1.9, 13.9],
      [1.2, 13.2],
      [2.1, 2.3],
    ] as const) {
      const places = hourPlaces(at(from), at(to));
      expect(places).toHaveLength(Math.ceil(to) - Math.floor(from));
      for (const [index, place] of places.entries()) {
        expect(place).toBeGreaterThanOrEqual(at(from));
        expect(place).toBeLessThanOrEqual(at(to));
        expect(hourOf(place).fromMs).toBe(at(Math.floor(from) + index));
      }
    }
  });

  test('every time has the place its hour is read at, also in an hour that is cut off', () => {
    const [from, to] = [at(3.97), at(15.1)];
    const places = hourPlaces(from, to);
    // 4:05 is nearer to the place of the hour before it than to its own.
    for (const hours of [3.97, 3.5, 4.08, 4.9, 14.99, 15, 15.09, 15.8])
      expect(hourPlaceAt(at(hours), from, to)).toBe(places[Math.floor(hours) - 3] ?? null);
    expect(hourPlaceAt(at(2.99), from, to)).toBeNull();
    expect(hourPlaceAt(at(16), from, to)).toBeNull();
  });
});
