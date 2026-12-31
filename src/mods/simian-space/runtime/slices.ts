/** Runs a calculation beside the drawing: a few milliseconds at a time, with a pause between. */

import type { AsyncContext } from 'gpui-kit';
import type { Steps } from '../model/steps.ts';

/** What a calculation came to, and how long it worked, pauses left out. */
export interface SlicedResult<Result> {
  readonly value: Result;
  readonly busyMs: number;
}

const SLICE_MS = 6;
const PAUSE_MS = 1;

/** Null when `isWanted` said no after a pause. */
export async function runInSlices<Result>(
  steps: Steps<Result>,
  task: Pick<AsyncContext, 'sleep'>,
  isWanted: () => boolean,
): Promise<SlicedResult<Result> | null> {
  let busyMs = 0;
  let sliceMs = Date.now();
  let step = steps.next();
  while (!step.done) {
    const nowMs = Date.now();
    if (nowMs - sliceMs >= SLICE_MS) {
      busyMs += nowMs - sliceMs;
      await task.sleep(PAUSE_MS);
      if (!isWanted()) return null;
      sliceMs = Date.now();
    }
    step = steps.next();
  }
  return { value: step.value, busyMs: busyMs + Date.now() - sliceMs };
}
