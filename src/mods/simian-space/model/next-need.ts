import type { SnapshotIndex } from './select/snapshot-index.ts';
import type { TopTab } from './types.ts';

/** One agent that needs a person: it waits for an answer, or it failed. */
export interface Need {
  readonly id: string;
  readonly failed: boolean;
  readonly sinceMs: number | null;
  readonly address: string;
}

/** Those that wait first, then those that failed; in both, the longest first. */
export function needsOf(index: SnapshotIndex): readonly Need[] {
  const needs: Need[] = [];
  for (const { id, status, sinceMs, address } of index.orderedBodies) {
    const failed = status === 'error';
    if (failed || index.attentionByBodyId.has(id)) needs.push({ id, failed, sinceMs, address });
  }
  return needs.sort(compareNeeds);
}

/**
 * The one after `last`, and after the end the first again. `last` may need nobody any more: its
 * place in the row still says who comes next.
 */
export function nextNeed(needs: readonly Need[], last: Need | null): Need | null {
  const later = last === null ? undefined : needs.find((need) => compareNeeds(need, last) > 0);
  return later ?? needs[0] ?? null;
}

/** What a press on "Needs you" does on this tab. */
export function needsYouHint(index: SnapshotIndex, tab: TopTab): string {
  const { failed, hint } = index.attention;
  const count = tab === 'agents' ? needsOf(index).length : 0;
  if (count > 0) {
    const goal =
      count === 1 ? 'Go to the one that needs you' : `Go to the next of ${count} that need you`;
    return failed.length > 0 ? `${goal} (${failed.length} failed)` : goal;
  }
  return failed.length > 0 ? hint : 'Needs you: agents that ask for your input, oldest first';
}

function compareNeeds(a: Need, b: Need): number {
  if (a.failed !== b.failed) return a.failed ? 1 : -1;
  const since = (a.sinceMs ?? Infinity) - (b.sinceMs ?? Infinity);
  return since || a.address.localeCompare(b.address);
}
