/**
 * Runs the repository test suite under deterministic randomized file/test orders
 * (fixed seeds plus one seed derived from the current UTC date) so cross-file state
 * leaks fail locally before CI.
 */

import { spawnSync } from 'node:child_process';

export const FIXED_ORDER_SEEDS: readonly number[] = [1, 2, 3];

/** Derives a positive integer seed from the UTC calendar date (`YYYYMMDD`). */
export function dateSeed(now: Date = new Date()): number {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const day = now.getUTCDate();
  return year * 10_000 + month * 100 + day;
}

/** Combines fixed seeds and the date seed without duplicates, preserving order. */
export function buildSeedList(
  fixedSeeds: readonly number[] = FIXED_ORDER_SEEDS,
  now: Date = new Date(),
): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const seed of [...fixedSeeds, dateSeed(now)]) {
    if (!seen.has(seed)) {
      seen.add(seed);
      out.push(seed);
    }
  }
  return out;
}

if (import.meta.main) {
  const seeds = buildSeedList();
  for (let i = 0; i < seeds.length; i += 1) {
    const seed = seeds[i];
    if (seed === undefined) continue;
    const label = i < FIXED_ORDER_SEEDS.length ? 'fixed' : 'date';
    console.log(
      `test-order (${i + 1}/${seeds.length}, ${label}): bun test --randomize --seed=${seed}`,
    );
    const result = spawnSync(process.execPath, ['test', '--randomize', `--seed=${seed}`], {
      encoding: 'utf8',
    });
    if (result.status !== 0) {
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      console.error(`test-order FAILED on seed ${seed}`);
      process.exit(result.status ?? 1);
    }
  }
  console.log(`test-order passed (${seeds.length} seeds: ${seeds.join(', ')})`);
}
