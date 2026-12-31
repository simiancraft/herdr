/**
 * Pure evidence for Activity: what a number was counted from. The chosen evidence is kept as a
 * meaning (a tile, some marks, or one lane), and its keys are looked up in the current view, so
 * it stays true when the view is built again. Imports ONLY from `model/`.
 */

import type { ActivityEntry, ActivityView } from './types.ts';

export type ActivityEvidence =
  | { readonly kind: 'needs-you' }
  | { readonly kind: 'finished-turns' }
  | { readonly kind: 'merged' }
  | { readonly kind: 'closed' }
  | { readonly kind: 'marks'; readonly laneKey: string; readonly momentKeys: readonly string[] }
  | { readonly kind: 'lane'; readonly laneKey: string };

export interface EvidenceMarks {
  /** Keys of the lanes or moments to bring out. */
  readonly keys: ReadonlySet<string>;
  /** Moments that are older than the time the lanes show. */
  readonly beforeRange: number;
}

export function isSameEvidence(a: ActivityEvidence | null, b: ActivityEvidence | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind === 'marks') {
    return b.kind === 'marks' && a.momentKeys.join(' ') === b.momentKeys.join(' ');
  }
  if (a.kind === 'lane') return b.kind === 'lane' && a.laneKey === b.laneKey;
  return a.kind === b.kind;
}

export function findEvidence(view: ActivityView, evidence: ActivityEvidence): EvidenceMarks {
  const keys = new Set(evidenceKeys(view, evidence));
  return { keys, beforeRange: canBeBeforeRange(view, evidence) ? countUnshown(view, keys) : 0 };
}

/** Every entry, or only those that stand for the evidence, newest first. */
export function shownEntries(
  view: ActivityView,
  evidence: ActivityEvidence | null,
  keys: ReadonlySet<string> | null,
): readonly ActivityEntry[] {
  if (evidence === null || keys === null) return view.entries;
  switch (evidence.kind) {
    case 'needs-you':
      return view.entries.filter((entry) => entry.kind === 'request' && keys.has(entry.laneKey));
    case 'lane':
      return view.entries.filter(
        (entry) => 'laneKey' in entry && entry.laneKey === evidence.laneKey,
      );
    default:
      return entriesOf(view.entries, keys);
  }
}

/** How many of an entry's marks belong to what is shown. */
export function shownMarks(
  entry: ActivityEntry,
  evidence: ActivityEvidence | null,
  keys: ReadonlySet<string> | null,
): number {
  const isWhole = evidence === null || evidence.kind === 'needs-you' || evidence.kind === 'lane';
  if (isWhole || keys === null) return entry.momentKeys.length;
  return entry.momentKeys.filter((key) => keys.has(key)).length;
}

// Every mark belongs to one entry, so the search ends with the last mark that was asked for.
function entriesOf(
  entries: readonly ActivityEntry[],
  keys: ReadonlySet<string>,
): readonly ActivityEntry[] {
  const found: ActivityEntry[] = [];
  let missing = keys.size;
  for (const entry of entries) {
    if (missing === 0) break;
    let held = 0;
    for (const key of entry.momentKeys) if (keys.has(key)) held += 1;
    if (held > 0) found.push(entry);
    missing -= held;
  }
  return found;
}

function canBeBeforeRange({ axis, tiles }: ActivityView, evidence: ActivityEvidence): boolean {
  switch (evidence.kind) {
    case 'needs-you':
    case 'lane':
      return false;
    case 'marks':
      return true;
    case 'finished-turns':
      return tiles.finishedTurns.period.fromMs < axis.fromMs;
    case 'merged':
    case 'closed':
      return tiles[evidence.kind].period.fromMs < axis.fromMs;
  }
}

function countUnshown(view: ActivityView, keys: ReadonlySet<string>): number {
  let unshown = keys.size;
  for (const { moments } of view.agentLanes) {
    for (const moment of moments) if (keys.has(moment.key)) unshown -= 1;
  }
  for (const { times } of view.factoryLanes) {
    if (!times.known) continue;
    for (const moment of times.moments) if (keys.has(moment.key)) unshown -= 1;
  }
  return unshown;
}

function evidenceKeys(view: ActivityView, evidence: ActivityEvidence): readonly string[] {
  const { tiles } = view;
  switch (evidence.kind) {
    case 'needs-you':
      return tiles.needsYou.agents.keys;
    case 'finished-turns':
      return tiles.finishedTurns.data.known ? tiles.finishedTurns.data.turns.keys : [];
    case 'merged':
    case 'closed': {
      const { data } = tiles[evidence.kind];
      return data.known ? data.items.keys : [];
    }
    case 'marks':
      return evidence.momentKeys;
    case 'lane':
      return [evidence.laneKey];
  }
}
