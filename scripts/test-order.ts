/**
 * Runs the repository test suite under deterministic randomized file/test orders
 * (fixed seeds plus one seed derived from the current UTC date) so cross-file state
 * leaks fail locally before CI.
 */

import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

import { scripts } from '../package.json';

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

type Order = number | null;

export function parallelOrders(processors = availableParallelism()): boolean {
  return processors >= 16;
}

/** The arguments for Bun in the `test` script of package.json. */
export function testArgs(script: string = scripts.test): string[] {
  const [program, ...args] = script.split(' ');
  if (program !== 'bun' || args[0] !== 'test') {
    throw new Error(`package.json: the script "test" must begin with "bun test", not "${script}"`);
  }
  return args;
}

function argsFor(seed: Order) {
  return seed === null ? testArgs() : [...testArgs(), '--randomize', `--seed=${seed}`];
}

interface Options {
  signal?: AbortSignal;
  cwd?: string;
  args?: string[];
}

export async function runOrder(seed: Order, { signal, cwd, args = argsFor(seed) }: Options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'order-'));
  const log = join(dir, 'output');
  try {
    const fd = openSync(log, 'w');
    // Nested fixture runners stay in the outer suite's process group.
    const group = process.platform !== 'win32' && !process.env.TEST_ORDER_CHILD;
    const start = () =>
      Bun.spawn([process.execPath, ...args], {
        cwd,
        detached: group,
        env: { ...process.env, TMPDIR: dir, TMP: dir, TEMP: dir, TEST_ORDER_CHILD: '1' },
        stdin: 'ignore',
        stdout: fd,
        stderr: fd,
      });
    const child = (() => {
      try {
        return start();
      } finally {
        closeSync(fd);
      }
    })();
    const stop = () => {
      if (group) {
        try {
          process.kill(-child.pid, 'SIGKILL');
          return;
        } catch {
          /* Already exited, or no process group. */
        }
      }
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    };
    signal?.addEventListener('abort', stop);
    try {
      const code = await child.exited;
      if (code !== 0 && group && !signal?.aborted) stop();
      return {
        code: code || (child.signalCode ? 1 : 0),
        failure: code === 0 && !child.signalCode ? null : `exit code ${child.signalCode ?? code}`,
        output: signal?.aborted ? '' : readFileSync(log, 'utf8'),
      };
    } finally {
      signal?.removeEventListener('abort', stop);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Stop at the first failure, but reap every sibling before returning. */
export async function runOrders(orders: Order[], parallel: boolean, args = argsFor) {
  const controller = new AbortController();
  let code = 0;
  const cancel = (status: number) => {
    if (code) return;
    code = status;
    controller.abort();
  };
  const interrupt = () => cancel(130);
  const terminate = () => cancel(143);
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', terminate);
  const run = async (seed: Order) => {
    if (code) return;
    const label = seed === null ? 'plain run' : `seed ${seed}`;
    try {
      const argv = args(seed);
      console.log(`test-order (${label}): bun ${argv.join(' ')}`);
      const result = await runOrder(seed, { signal: controller.signal, args: argv });
      if (code) return;
      if (result.failure) {
        cancel(result.code);
        process.stderr.write(result.output);
        console.error(`test-order FAILED on ${label}: ${result.failure}`);
      } else if (seed === null) process.stdout.write(result.output);
    } catch (error) {
      if (!code) {
        cancel(1);
        console.error(`test-order FAILED on ${label}`, error);
      }
    }
  };
  try {
    if (parallel) await Promise.all(orders.map(run));
    else for (const seed of orders) await run(seed);
    return code;
  } finally {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', terminate);
  }
}

export function namedOrder(name: string | undefined, day: string | undefined): Order {
  const now = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(now.getTime()) || now.toISOString().slice(0, 10) !== day) {
    throw new Error('Expected a UTC day in YYYY-MM-DD form');
  }
  if (name === 'plain') return null;
  if (name === 'date') return dateSeed(now);
  const seed = FIXED_ORDER_SEEDS.find((value) => String(value) === name);
  if (seed === undefined) throw new Error(`Unknown test order: ${name}`);
  return seed;
}

if (import.meta.main) {
  const [flag, name, day] = process.argv.slice(2);
  if (flag === '--order') {
    process.exitCode = await runOrders([namedOrder(name, day)], false);
  } else {
    const seeds = buildSeedList();
    const orders = process.argv.includes('--with-plain') ? [null, ...seeds] : seeds;
    const code = await runOrders(orders, parallelOrders());
    if (code) process.exitCode = code;
    else console.log(`test-order passed (${seeds.length} seeds: ${seeds.join(', ')})`);
  }
}
