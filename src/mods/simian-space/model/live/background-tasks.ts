/**
 * What an agent's terminal reports beside the agent itself, such as its sub-agents: name and
 * state as Herdr has them, and since when the mod has seen them. In memory only: a title may say
 * what somebody works on, so it is shown and never stored. Pure, no I/O and no clock.
 */

import type { AgentStatus, LiveInput, RawBackgroundTask } from '../types.ts';

export interface BackgroundTask {
  readonly id: string;
  readonly app: string | null;
  readonly title: string | null;
  readonly state: AgentStatus;
  /**
   * When this window first saw it. Herdr reports no start, so the time since then is a lower
   * bound: "at least 6 min".
   */
  readonly firstSeenMs: number;
}

interface TerminalTasks {
  readonly createdMs: number | null;
  readonly tasks: readonly BackgroundTask[];
}

/** By terminal address; one without tasks is not in it. */
export type SeenTasks = ReadonlyMap<string, TerminalTasks>;

export const NO_TASKS: SeenTasks = new Map();

/**
 * Takes over what Herdr reports now. A task that is gone is forgotten, and one that comes back
 * counts from then. An agent's list stays the same array while nothing in it changes.
 */
export function observeBackgroundTasks(
  seen: SeenTasks,
  terminals: LiveInput['terminals'],
  nowMs: number,
): SeenTasks {
  const next = new Map<string, TerminalTasks>();
  for (const { address, state, createdMs = null, backgroundTasks = [] } of terminals) {
    if (state === 'finished' || backgroundTasks.length === 0) continue;
    const kept = seen.get(address);
    // Another program at the same address may use the same ids.
    const before = kept?.createdMs === createdMs ? kept.tasks : [];
    const tasks = backgroundTasks.map((task) => observed(task, before, nowMs));
    const same =
      tasks.length === before.length && tasks.every((task, index) => task === before[index]);
    next.set(address, { createdMs, tasks: same ? before : tasks });
  }
  return next;
}

function observed(
  task: RawBackgroundTask,
  before: readonly BackgroundTask[],
  nowMs: number,
): BackgroundTask {
  const known = before.find(({ id }) => id === task.id);
  if (known === undefined) return { ...task, firstSeenMs: nowMs };
  const same = known.app === task.app && known.title === task.title && known.state === task.state;
  return same ? known : { ...task, firstSeenMs: known.firstSeenMs };
}
