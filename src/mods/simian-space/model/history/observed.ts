/**
 * What was observed on one day: the stretches of time in which Simian Space looked, and the
 * changes of the agents it saw in them. Put in order, without doubles, and cut to what is kept.
 */

import { isValidEpochMs } from '../time.ts';
import {
  formatHistoryAgentKey,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryAgentState,
  type HistoryCoverageSpan,
  isGoneEntry,
} from './types.ts';

export const SPAN_MERGE_EPSILON_MS = 1_000;

export function coalesceSpans(raw: readonly HistoryCoverageSpan[]): HistoryCoverageSpan[] {
  const valid = raw
    .filter((s) => isValidEpochMs(s.startMs) && isValidEpochMs(s.endMs) && s.endMs >= s.startMs)
    .sort((x, y) => x.startMs - y.startMs || x.endMs - y.endMs);
  const out: HistoryCoverageSpan[] = [];
  for (const span of valid) {
    const prev = out[out.length - 1];
    if (prev !== undefined && span.startMs <= prev.endMs + SPAN_MERGE_EPSILON_MS) {
      out[out.length - 1] = {
        startMs: prev.startMs,
        endMs: Math.max(prev.endMs, span.endMs),
      };
    } else {
      out.push({ startMs: span.startMs, endMs: span.endMs });
    }
  }
  return out;
}

export function deduplicateAndSortChanges(
  raw: readonly HistoryAgentChange[],
): HistoryAgentChange[] {
  const seen = new Map<string, HistoryAgentChange>();
  for (const change of raw) {
    const key = changeDedupKey(change);
    if (!seen.has(key)) {
      seen.set(key, change);
    }
  }
  return [...seen.values()].sort((x, y) => {
    if (x.atMs !== y.atMs) return x.atMs - y.atMs;
    const kx = formatHistoryAgentKey(x.agent);
    const ky = formatHistoryAgentKey(y.agent);
    if (kx !== ky) return kx < ky ? -1 : 1;
    const xInit = x.from === null ? 0 : 1;
    const yInit = y.from === null ? 0 : 1;
    if (xInit !== yInit) return xInit - yInit;
    const tx = x.turn ?? -1;
    const ty = y.turn ?? -1;
    if (tx !== ty) return tx - ty;
    const fx = x.from ?? '';
    const fy = y.from ?? '';
    if (fx !== fy) return fx < fy ? -1 : 1;
    return x.to < y.to ? -1 : x.to > y.to ? 1 : 0;
  });
}

/**
 * Joins two lists of changes, each in the order that `deduplicateAndSortChanges` gives. Only the time
 * that both of them know is sorted again: a day of many files must not cost more with each of them.
 */
export function joinChanges(
  a: readonly HistoryAgentChange[],
  b: readonly HistoryAgentChange[],
): HistoryAgentChange[] {
  const [firstA, firstB, lastA, lastB] = [a[0], b[0], a.at(-1), b.at(-1)];
  if (firstA === undefined || firstB === undefined || lastA === undefined || lastB === undefined) {
    return deduplicateAndSortChanges([...a, ...b]);
  }
  if (!(isInTimeOrder(a) && isInTimeOrder(b))) return deduplicateAndSortChanges([...a, ...b]);
  const bothFromMs = Math.max(firstA.atMs, firstB.atMs);
  const bothToMs = Math.min(lastA.atMs, lastB.atMs);
  const before: HistoryAgentChange[] = [];
  const shared: HistoryAgentChange[] = [];
  const after: HistoryAgentChange[] = [];
  for (const list of [a, b]) {
    for (const change of list) {
      if (change.atMs < bothFromMs) before.push(change);
      else if (change.atMs > bothToMs) after.push(change);
      else shared.push(change);
    }
  }
  return [...before, ...deduplicateAndSortChanges(shared), ...after];
}

export function cutLegacyFullFileAtNextSpan(
  coalescedSpans: readonly HistoryCoverageSpan[],
  dedupedChanges: readonly HistoryAgentChange[],
): { readonly spans: HistoryCoverageSpan[]; readonly changes: HistoryAgentChange[] } {
  const firstKept = dedupedChanges[0];
  if (firstKept === undefined) {
    return { spans: [], changes: [] };
  }
  const nextSpan = coalescedSpans.find((s) => s.startMs > firstKept.atMs);
  if (nextSpan === undefined) {
    return { spans: [], changes: [] };
  }
  const cutMs = nextSpan.startMs;
  return {
    spans: coalescedSpans.filter((s) => s.startMs >= cutMs),
    changes: dedupedChanges.filter((c) => c.atMs >= cutMs),
  };
}

export function sliceChangesAndSpans(
  coalescedSpans: readonly HistoryCoverageSpan[],
  dedupedChanges: readonly HistoryAgentChange[],
  keep: number,
): { readonly spans: HistoryCoverageSpan[]; readonly changes: HistoryAgentChange[] } {
  if (keep <= 0) {
    return {
      spans: dedupedChanges.length > 0 ? [] : [...coalescedSpans],
      changes: [],
    };
  }
  if (keep >= dedupedChanges.length) {
    return { spans: [...coalescedSpans], changes: [...dedupedChanges] };
  }

  const splitIdx = dedupedChanges.length - keep;
  const keptTail = dedupedChanges.slice(splitIdx);
  const firstKept = keptTail[0];
  if (firstKept === undefined) {
    return { spans: [], changes: [] };
  }
  const cutMs = firstKept.atMs;

  const cutSpans: HistoryCoverageSpan[] = [];
  let splitSpan: HistoryCoverageSpan | null = null;
  for (const span of coalescedSpans) {
    if (span.endMs < cutMs) continue;
    if (span.startMs <= cutMs) {
      splitSpan = span;
      cutSpans.push({ startMs: cutMs, endMs: span.endMs });
    } else {
      cutSpans.push(span);
    }
  }

  if (splitSpan === null) {
    return { spans: cutSpans, changes: keptTail };
  }

  const activeAtCut = new Map<
    string,
    {
      readonly agent: HistoryAgentKey;
      readonly state: HistoryAgentState;
      readonly turn: number | null;
    }
  >();
  for (let i = 0; i < splitIdx; i += 1) {
    const c = dedupedChanges[i];
    if (c === undefined) continue;
    if (c.atMs < splitSpan.startMs || c.atMs > splitSpan.endMs) continue;
    const key = formatHistoryAgentKey(c.agent);
    if (isGoneEntry(c)) {
      activeAtCut.delete(key);
      continue;
    }
    const prev = activeAtCut.get(key);
    activeAtCut.set(key, {
      agent: c.agent,
      state: c.to,
      turn: c.turn ?? prev?.turn ?? null,
    });
  }

  if (activeAtCut.size === 0) {
    return { spans: cutSpans, changes: keptTail };
  }

  // An entry without a turn stands before one with a turn of the same time: a sighting added
  // beside it would come after it and undo it.
  const saidAtCut = new Set<string>();
  for (const c of keptTail) {
    if (c.atMs > cutMs) break;
    if (c.from === null || c.turn === null) saidAtCut.add(formatHistoryAgentKey(c.agent));
  }

  const rolled: HistoryAgentChange[] = [];
  for (const [key, snap] of activeAtCut.entries()) {
    if (saidAtCut.has(key)) continue;
    rolled.push({
      atMs: cutMs,
      agent: snap.agent,
      from: null,
      to: snap.state,
      turn: snap.turn,
    });
  }
  if (rolled.length === 0) {
    return { spans: cutSpans, changes: keptTail };
  }
  return {
    spans: cutSpans,
    changes: deduplicateAndSortChanges([...rolled, ...keptTail]),
  };
}

function changeDedupKey(change: HistoryAgentChange): string {
  return `${change.atMs}|${formatHistoryAgentKey(change.agent)}|${change.from ?? ''}|${change.to}|${change.turn ?? ''}`;
}

function isInTimeOrder(changes: readonly HistoryAgentChange[]): boolean {
  return changes.every((change, i) => i === 0 || (changes[i - 1]?.atMs ?? 0) <= change.atMs);
}
