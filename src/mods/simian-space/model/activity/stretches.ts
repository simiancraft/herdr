/**
 * Pure stretches of one agent lane: observed states from the history timeline, and every gap
 * between them named for why it was not observed. Together they cover a window exactly.
 * Imports ONLY from `model/`.
 */

import type { AgentTimeline } from '../history/aggregate.ts';
import type { HistoryCoverageSpan } from '../history/types.ts';
import type { ActivityUnobservedReason, AgentStretch } from './types.ts';

interface LaneStretches {
  readonly stretches: readonly AgentStretch[];
  /** Time in a known state (working, waiting, or idle). */
  readonly observedMs: number;
  /** Time the agent was seen at all, including in an unknown state. */
  readonly seenMs: number;
  readonly workingMs: number;
}

/**
 * Covers `[fromMs, toMs]` with stretches, oldest first, without overlap, merging neighbours of
 * the same kind. `segments` and `spans` are sorted; one cursor walks each, so this is linear.
 */
export function buildStretches(
  segments: AgentTimeline['segments'],
  spans: readonly HistoryCoverageSpan[],
  fromMs: number,
  toMs: number,
): LaneStretches {
  const out: AgentStretch[] = [];
  const spanCursor = { index: 0 };
  let cursor = fromMs;
  let observedMs = 0;
  let seenMs = 0;
  let workingMs = 0;
  for (const segment of segments) {
    if (segment.endMs <= cursor) continue;
    if (segment.startMs >= toMs) break;
    const start = Math.max(segment.startMs, cursor);
    const end = Math.min(segment.endMs, toMs);
    if (start > cursor) fillGap(out, spans, spanCursor, cursor, start);
    const stretch = stretchFor(segment.state, start, end);
    pushStretch(out, stretch);
    if (segment.state !== 'gone') seenMs += end - start;
    if (stretch.state !== 'unobserved') observedMs += end - start;
    if (stretch.state === 'working') workingMs += end - start;
    cursor = end;
  }
  if (cursor < toMs) fillGap(out, spans, spanCursor, cursor, toMs);
  return { stretches: out, observedMs, seenMs, workingMs };
}

function stretchFor(
  state: AgentTimeline['segments'][number]['state'],
  fromMs: number,
  toMs: number,
): AgentStretch {
  switch (state) {
    case 'working':
      return { state: 'working', status: state, fromMs, toMs };
    case 'blocked':
      return { state: 'waiting', status: state, fromMs, toMs };
    case 'done':
    case 'idle':
    case 'error':
      return { state: 'idle', status: state, fromMs, toMs };
    case 'unknown':
      return unobserved('state-unknown', fromMs, toMs);
    case 'gone':
      return unobserved('gone', fromMs, toMs);
  }
}

function unobserved(reason: ActivityUnobservedReason, fromMs: number, toMs: number): AgentStretch {
  return { state: 'unobserved', reason, fromMs, toMs };
}

// Inside a coverage span the agent was not there or not reported; outside one nothing was recorded.
function fillGap(
  out: AgentStretch[],
  spans: readonly HistoryCoverageSpan[],
  spanCursor: { index: number },
  fromMs: number,
  toMs: number,
): void {
  let at = fromMs;
  while (at < toMs) {
    const span = spans[spanCursor.index];
    if (span === undefined || span.startMs >= toMs) {
      pushStretch(out, unobserved('not-recording', at, toMs));
      return;
    }
    if (span.endMs <= at) {
      spanCursor.index += 1;
      continue;
    }
    if (span.startMs > at) {
      pushStretch(out, unobserved('not-recording', at, span.startMs));
      at = span.startMs;
    }
    const end = Math.min(span.endMs, toMs);
    pushStretch(out, unobserved('not-seen', at, end));
    at = end;
  }
}

function pushStretch(out: AgentStretch[], next: AgentStretch): void {
  if (next.toMs <= next.fromMs) return;
  const last = out[out.length - 1];
  if (last !== undefined && last.toMs === next.fromMs && isSameKind(last, next)) {
    out[out.length - 1] = { ...last, toMs: next.toMs };
    return;
  }
  out.push(next);
}

function isSameKind(a: AgentStretch, b: AgentStretch): boolean {
  if (a.state === 'unobserved') return b.state === 'unobserved' && a.reason === b.reason;
  return b.state !== 'unobserved' && a.state === b.state && a.status === b.status;
}
