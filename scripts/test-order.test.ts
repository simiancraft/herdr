import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { buildSeedList, dateSeed, FIXED_ORDER_SEEDS, parallelOrders } from './test-order.ts';

describe('test-order seed helpers', () => {
  test('dateSeed derives a YYYYMMDD integer in UTC', () => {
    expect(dateSeed(new Date('2026-04-09T23:30:00Z'))).toBe(20260409);
    expect(dateSeed(new Date('2026-12-30T00:05:00Z'))).toBe(20261230);
  });

  test('buildSeedList appends the date seed to fixed seeds without duplicates', () => {
    const d = new Date('2026-12-30T12:00:00Z');
    expect(buildSeedList(FIXED_ORDER_SEEDS, d)).toEqual([1, 2, 3, 20261230]);
    expect(buildSeedList([1, 20261230], d)).toEqual([1, 20261230]);
  });
});

test('only machines with at least sixteen available processors overlap orders', () => {
  expect(parallelOrders(15)).toBe(false);
  expect(parallelOrders(16)).toBe(true);
});

test('a failing order reports its seed and stops a waiting sibling', () => {
  const runner = JSON.stringify(join(import.meta.dir, 'test-order.ts'));
  const result = Bun.spawnSync(
    [
      process.execPath,
      '-e',
      `
    import {runOrders} from ${runner};
    process.exitCode = await runOrders([1,2],true, seed => ['-e',seed === 1 ?
      'setTimeout(() => process.exit(0), 30000)' :
      'console.error("invented failure"); process.exit(7)']);
  `,
    ],
    {
      timeout: 4000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, TEST_ORDER_CHILD: '1' },
    },
  );
  expect(result.exitCode).toBe(7);
  expect(result.stderr.toString()).toContain('invented failure');
  expect(result.stderr.toString()).toContain('test-order FAILED on seed 2: exit code 7');
});
