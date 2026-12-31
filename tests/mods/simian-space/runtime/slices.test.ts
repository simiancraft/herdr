import { expect, setSystemTime, test } from 'bun:test';
import type { Steps } from '../../../../src/mods/simian-space/model/steps.ts';
import { runInSlices } from '../../../../src/mods/simian-space/runtime/slices.ts';

const start = Date.parse('2026-06-16T09:00:00Z');

/** Ten pieces of work of four milliseconds each, on a clock that only the work moves. */
function* work(): Steps<string> {
  for (let i = 1; i <= 10; i += 1) {
    setSystemTime(new Date(start + 4 * i));
    yield;
  }
  return 'done';
}

function task() {
  let pauses = 0;
  return {
    pauses: () => pauses,
    sleep: () => {
      pauses += 1;
      return Promise.resolve();
    },
  };
}

test('works a few milliseconds at a time and counts only the work', async () => {
  setSystemTime(new Date(start));
  try {
    const host = task();
    expect(await runInSlices(work(), host, () => true)).toEqual({ value: 'done', busyMs: 40 });
    expect(host.pauses()).toBe(5);
  } finally {
    setSystemTime();
  }
});

test('stops after a pause when nobody wants the result any more', async () => {
  setSystemTime(new Date(start));
  try {
    const host = task();
    expect(await runInSlices(work(), host, () => host.pauses() < 2)).toBeNull();
    expect(host.pauses()).toBe(2);
  } finally {
    setSystemTime();
  }
});
