/**
 * What the mod may build while it loads, before anyone opens a screen, and what may be in the file
 * that loads each time.
 *
 * Herdr keeps everything an earlier load of a mod built, so each save or update costs it again until
 * the window's script memory (about 256 MB) is nearly used up and Herdr restarts all of its mods.
 * A list of 10,000 demo rows built on loading once cost 4 MB each time. Build such data on first use.
 */

import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { build } from '../../../../scripts/build.ts';

const ROOT = resolve(import.meta.dir, '../../../..');

/** Loads one file of the mod in a process of its own, where no other test has loaded a part of it. */
const countKept = (file: string) => `
import { heapStats } from 'bun:jsc';
import { installKitStandin } from './tests/mods/simian-space/kit-standin.ts';
const count = () => {
  Bun.gc(true);
  const counts = heapStats().objectTypeCounts;
  return ['Object', 'Array', 'Map', 'Set'].reduce((sum, type) => sum + (counts[type] ?? 0), 0);
};
await installKitStandin();
const before = count();
await import('./src/mods/simian-space/${file}');
console.log(count() - before);
`;

/** Objects, arrays, maps, and sets that are left; each limit is ceil(measured * 1.1). */
test.each([
  { file: 'main.ts', measured: 2922, limit: 3215 },
  { file: 'components.ts', measured: 7524, limit: 8277 },
])('loading $file builds no large lists', ({ file, limit }) => {
  const run = Bun.spawnSync([process.execPath, '-e', countKept(file)], { cwd: ROOT });
  const kept = Number(run.stdout.toString().trim());

  expect(run.exitCode, run.stderr.toString()).toBe(0);
  expect(kept).toBeGreaterThan(0);
  expect(kept).toBeLessThanOrEqual(limit);
});

test('the catalogue and its examples are in components.js only', async () => {
  const built = await build(ROOT);
  const modulesOf = (file: string) =>
    new TextDecoder()
      .decode(built.get(`mods/simian-space/mods/simian-space/${file}`))
      .split('\n')
      .filter((line) => /^\/\/ src\/lib\/.*\/(?:scene|catalogue)\.ts$/.test(line));
  expect(modulesOf('components.js').length).toBeGreaterThan(50);
  expect(modulesOf('main.js')).toEqual([]);
});
