import { describe, expect, test } from 'bun:test';
import {
  countLoad,
  memoryLeft,
  ScriptLoads,
} from '../../../../src/mods/simian-space/runtime/script-loads.ts';

describe('script loads', () => {
  test('each build adds one to the count its script engine keeps', () => {
    const engine = {};
    expect(countLoad(engine, 1000)).toEqual({ count: 1, firstAtMs: 1000, lastAtMs: 1000 });
    countLoad(engine, 2000);
    expect(countLoad(engine, 3000)).toEqual({ count: 3, firstAtMs: 1000, lastAtMs: 3000 });
    expect(countLoad({}, 4000).count).toBe(1);
  });

  test('a record that cannot be read starts a new count', () => {
    for (const simianSpaceLoads of ['4', { count: 0, firstAtMs: 1, lastAtMs: 1 }, { count: 2 }])
      expect(countLoad({ simianSpaceLoads }, 5000)).toEqual({
        count: 1,
        firstAtMs: 5000,
        lastAtMs: 5000,
      });
  });

  test('a second view of the same build is not another load', () => {
    expect(new ScriptLoads().record).toBe(new ScriptLoads().record);
  });

  test('the search finds the last megabyte granted in at most ten tries', () => {
    for (const left of [0, 1, 54, 143, 233, 511]) {
      let tries = 0;
      const reading = memoryLeft((megabytes) => {
        tries += 1;
        return megabytes <= left;
      });
      expect(reading).toEqual({ megabytes: left, atLeast: false });
      expect(tries).toBeLessThanOrEqual(10);
    }
  });

  test('a full grant ends the search at once', () => {
    let tries = 0;
    expect(
      memoryLeft(() => {
        tries += 1;
        return true;
      }),
    ).toEqual({ megabytes: 512, atLeast: true });
    expect(tries).toBe(1);
  });
});
