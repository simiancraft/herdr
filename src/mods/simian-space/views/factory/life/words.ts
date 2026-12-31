/** What a factory's record state is called, in words. Pure. */

import { formatDay, formatMonth } from '../../../../../lib/simian-herdr-ui/behaviors/time-ticks.ts';
import { keptOf } from '../../../model/factory/life.ts';
import type {
  FactoryRecordState,
  FailedReason,
  StaleReason,
} from '../../../model/factory/record-progress.ts';

const FAILED: Readonly<Record<FailedReason, string>> = {
  'not-read': 'a repository could not be read',
  'read-failed': 'reading failed',
  'not-saved': 'the record could not be saved',
  'unreadable-file': 'the record file is unreadable',
  'newer-version': 'its record is from a newer version of this mod',
};

const STALE: Readonly<Record<StaleReason, string>> = {
  'update-failed': 'last update failed',
  'not-saved': 'not saved',
  'out-of-date': 'out of date',
  'factory-paused': 'factory paused',
};

/** Says why a factory has no line, or what to know about its line; `null` when all is well. */
export function recordWords(state: FactoryRecordState): string | null {
  switch (state.kind) {
    case 'waiting':
      return state.on === 'board' ? 'waiting for its board to be read' : 'opening its record';
    case 'not-started':
      return 'not started';
    case 'reading': {
      // The first reading goes from the oldest item forward.
      const { from, reachesMs } = state;
      if (from === null) return 'reading history';
      const upTo = reachesMs === null ? '' : ` to ${formatMonth(reachesMs)}`;
      return `reading history, ${formatMonth(from)}${upTo}`;
    }
    case 'paused':
      return `paused until ${clock(state.untilMs)}`;
    case 'failed': {
      const names = state.reason === 'not-read' ? `: ${state.repositories.join(', ')}` : '';
      return `${FAILED[state.reason]}${names}`;
    }
    case 'stale':
      return `${STALE[state.reason]}, read ${formatDay(state.readAtMs)}`;
    case 'ready':
      return null;
  }
}

/** Says from when the record counts, when it does not reach back to the beginning. */
export function sinceWords(state: FactoryRecordState): string | null {
  const from = keptOf(state)?.completeFromMs ?? null;
  return from === null ? null : `since ${formatDay(from)}, ${new Date(from).getFullYear()}`;
}

/** True when asking again can help. */
export function canRetry(state: FactoryRecordState): boolean {
  if (state.kind === 'stale') {
    return state.reason === 'update-failed' || state.reason === 'not-saved';
  }
  return state.kind === 'failed' && state.reason !== 'newer-version';
}

function clock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
