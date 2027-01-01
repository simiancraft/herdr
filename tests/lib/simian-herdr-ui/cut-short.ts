import { runInNewContext } from 'node:vm';

/**
 * Ends `work` from outside while it stands in `hold`, as Herdr ends a render that takes too long:
 * neither `catch` nor `finally` of the work runs.
 */
export function cutShort(work: (hold: () => never) => unknown): void {
  let held = false;
  const hold = (): never => {
    held = true;
    for (;;);
  };
  // On a loaded machine the time can be up before the work has come to `hold`.
  while (!held) {
    try {
      runInNewContext('work()', { work: () => work(hold) }, { timeout: 20 });
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('timed out'))) throw error;
    }
  }
}
