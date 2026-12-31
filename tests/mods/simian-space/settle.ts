/**
 * Waiting for the thing itself instead of for a fixed time, so that a loaded machine only makes
 * a test slower and never makes it fail.
 */

/** Collects the tasks a test host starts and waits for all of them, also the ones they start. */
export function taskTracker() {
  const pending: Promise<unknown>[] = [];
  return {
    track(task: Promise<unknown>): void {
      // The host under test reports failures itself; here only the end of the work counts.
      pending.push(task.catch(() => {}));
    },
    async settled(): Promise<void> {
      while (pending.length > 0) await Promise.all(pending.splice(0));
    },
  };
}

/** Polls `condition` for work no task carries, such as an unlink nobody awaits. */
export async function until(condition: () => boolean, what: string, limitMs = 4_000) {
  const end = Date.now() + limitMs;
  while (!condition()) {
    if (Date.now() > end) throw new Error(`Still not true after ${limitMs} ms: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}
