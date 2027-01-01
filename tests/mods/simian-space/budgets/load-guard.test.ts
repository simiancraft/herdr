/**
 * What the mod may build while it loads, before anyone opens a screen.
 *
 * Herdr keeps everything an earlier load of a mod built, so each save or update costs it again until
 * the window's script memory (about 256 MB) is nearly used up and Herdr restarts all of its mods.
 * A list of 10,000 demo rows built on loading once cost 4 MB each time. Build such data on first use.
 */

import { expect, test } from 'bun:test';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../../../..');

/** Measured 8,606 objects, arrays, maps, and sets; ceil(measured * 1.1). */
const MAX_KEPT_BY_LOADING = 9467;

/** Loads the whole mod in a process of its own, where no other test has loaded a part of it. */
const COUNT_KEPT = `
import { heapStats } from 'bun:jsc';
import { installKitStandin } from './tests/mods/simian-space/kit-standin.ts';
const count = () => {
  Bun.gc(true);
  const counts = heapStats().objectTypeCounts;
  return ['Object', 'Array', 'Map', 'Set'].reduce((sum, type) => sum + (counts[type] ?? 0), 0);
};
await installKitStandin();
const before = count();
await import('./src/mods/simian-space/main.ts');
console.log(count() - before);
`;

test('loading the mod builds no large lists', () => {
  const run = Bun.spawnSync([process.execPath, '-e', COUNT_KEPT], { cwd: ROOT });
  const kept = Number(run.stdout.toString().trim());

  expect(run.exitCode, run.stderr.toString()).toBe(0);
  expect(kept).toBeGreaterThan(0);
  expect(kept).toBeLessThanOrEqual(MAX_KEPT_BY_LOADING);
});
