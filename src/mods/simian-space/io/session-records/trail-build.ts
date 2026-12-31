/** Adds what successive runs read of one agent's files into the trail a view shows. Pure. */

import type { AgentTrail, TrailBucket, TrailContextPoint } from '../../model/session/trail.ts';
import type { ParsedTrailFile, TrailPiece, TrailSums } from './trail-parse.ts';
import {
  AGENT_TRAIL_MAX_CONTEXT,
  AGENT_TRAIL_MAX_SPAN_MS,
  AGENT_TRAIL_RESET_ECHO_MS,
} from './trail-script.ts';

const FIVE_MS = 300_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const MAX_RESETS = 200;
const EMPTY_PIECE: TrailPiece = { context: [], resets: [], buckets: new Map() };
const NOTHING: TrailSums = { written: 0, readNew: 0, readCached: 0, toolCalls: 0 };

/** The one entry for all sub-agent records of a Claude Code session. */
const HELPERS_ID = '0:0';

/** What is remembered of one file between runs. Keyed by device and inode number. */
export type TrailFiles = ReadonlyMap<string, ParsedTrailFile>;

/** Folds one run's lines for one agent into what was remembered. */
export function mergeTrailFiles(
  previous: TrailFiles,
  incoming: readonly ParsedTrailFile[],
): TrailFiles {
  const own = incoming.find((file) => !file.helper);
  const replaced =
    own !== undefined && [...previous.values()].some((file) => !file.helper && file.id !== own.id);
  const files = new Map(replaced ? [] : previous);
  if (own?.anew) {
    // Counted by time and not by place, so the helpers of the same session stay counted.
    for (const id of previous.keys()) if (id !== HELPERS_ID) files.delete(id);
  }
  for (const file of incoming) {
    const before = file.anew ? undefined : files.get(file.id);
    files.set(file.id, {
      ...file,
      flags: file.flags | (before?.flags ?? 0),
      sessionStartMs: file.sessionStartMs ?? before?.sessionStartMs ?? null,
      knownFromMs:
        file.id === HELPERS_ID
          ? latest(file.knownFromMs, before?.knownFromMs ?? null)
          : (file.knownFromMs ?? before?.knownFromMs ?? null),
      contextLimit: file.contextLimit ?? before?.contextLimit ?? null,
      done: before === undefined ? file.done : addPieces([before.done, file.done]),
    });
  }
  return files;
}

/** The trail at the reading machine's `nowMs`, or null while nothing dates the record's start. */
export function buildAgentTrail(files: TrailFiles, nowMs: number): AgentTrail | null {
  const own = [...files.values()].find((file) => !file.helper);
  if (own === undefined) return null;
  // Nothing dated the place where the first run stopped: the first answer after it does.
  const readFromMs =
    own.knownFromMs ?? own.done.context[0]?.atMs ?? own.tail.context[0]?.atMs ?? null;
  if (readFromMs === null) return null;
  const all = [...files.values()];
  const sum = addPieces(all.flatMap((file) => [file.done, file.tail]));
  const flags = all.reduce((bits, file) => bits | file.flags, 0);
  // A record stamped at this very moment still falls inside the last stretch.
  const untilMs = Math.max(nowMs, (sum.context.at(-1)?.atMs ?? -1) + 1);
  const fromMs = Math.max(Math.min(readFromMs, untilMs), untilMs - AGENT_TRAIL_MAX_SPAN_MS);
  const helpersFromMs = files.get(HELPERS_ID)?.knownFromMs ?? null;
  return {
    ...(helpersFromMs !== null && helpersFromMs > fromMs ? { helpersFromMs } : {}),
    knownFromMs: fromMs,
    knownUntilMs: untilMs,
    sessionStartMs: own.sessionStartMs,
    contextLimit: own.contextLimit,
    context: sum.context.filter((point) => point.atMs >= fromMs),
    resets: sum.resets.filter((atMs) => atMs >= fromMs),
    buckets: fillBuckets(sum.buckets, fromMs, untilMs, flags),
    // From the joined flags: a run that only adds to a record does not say again what is missing.
    pullRequests: own.pullRequests && { ...own.pullRequests, atLeast: (own.flags & 8) !== 0 },
  };
}

function latest(a: number | null, b: number | null): number | null {
  return a === null || b === null ? (a ?? b) : Math.max(a, b);
}

/** Every stretch from `fromMs` to `untilMs`, so a quiet one reads as zero and not as unknown. */
function fillBuckets(
  sums: ReadonlyMap<number, TrailSums>,
  fromMs: number,
  untilMs: number,
  flags: number,
): TrailBucket[] {
  const coarseBefore = Math.floor((untilMs - DAY_MS) / HOUR_MS) * HOUR_MS;
  const byStart = new Map<number, TrailSums>();
  for (const [start, part] of sums) {
    const size = start < coarseBefore ? HOUR_MS : FIVE_MS;
    addSums(byStart, Math.floor(start / size) * size, part);
  }
  const buckets: TrailBucket[] = [];
  let start = Math.floor(fromMs / (fromMs < coarseBefore ? HOUR_MS : FIVE_MS));
  start *= fromMs < coarseBefore ? HOUR_MS : FIVE_MS;
  while (start < untilMs) {
    const next = start + (start < coarseBefore ? HOUR_MS : FIVE_MS);
    const part = byStart.get(start) ?? NOTHING;
    buckets.push({
      fromMs: Math.max(start, fromMs),
      toMs: Math.min(next, untilMs),
      written: flags & 1 ? part.written : null,
      readNew: flags & 2 ? part.readNew : null,
      readCached: flags & 4 ? part.readCached : null,
      toolCalls: part.toolCalls,
      ...(part.helpers === undefined ? {} : { helpers: part.helpers }),
    });
    start = next;
  }
  return buckets;
}

function addSums(into: Map<number, TrailSums>, start: number, part: TrailSums): void {
  const before = into.get(start) ?? NOTHING;
  const helpers =
    before.helpers && part.helpers
      ? addParts(before.helpers, part.helpers)
      : (before.helpers ?? part.helpers);
  into.set(start, { ...addParts(before, part), ...(helpers === undefined ? {} : { helpers }) });
}

function addParts(a: TrailSums, b: TrailSums) {
  return {
    written: a.written + b.written,
    readNew: a.readNew + b.readNew,
    readCached: a.readCached + b.readCached,
    toolCalls: a.toolCalls + b.toolCalls,
  };
}

function addPieces(pieces: readonly TrailPiece[]): TrailPiece {
  if (pieces.length === 0) return EMPTY_PIECE;
  const buckets = new Map<number, TrailSums>();
  for (const piece of pieces) {
    for (const [start, part] of piece.buckets) addSums(buckets, start, part);
  }
  // One reset may be written as two lines, and those may fall into two pieces.
  let lastMs = Number.NEGATIVE_INFINITY;
  const resets = pieces
    .flatMap((piece) => piece.resets)
    .sort((a, b) => a - b)
    .filter((atMs) => {
      if (atMs - lastMs <= AGENT_TRAIL_RESET_ECHO_MS) return false;
      lastMs = atMs;
      return true;
    })
    .slice(-MAX_RESETS);
  return {
    context: thinContext(
      pieces.flatMap((p) => p.context),
      resets,
    ),
    resets,
    buckets,
  };
}

/** The same choice the script makes: ends, both sides of each reset, and each stretch's peak. */
function thinContext(points: TrailContextPoint[], resets: readonly number[]): TrailContextPoint[] {
  points.sort((a, b) => a.atMs - b.atMs);
  const first = points[0];
  const last = points.at(-1);
  if (points.length <= AGENT_TRAIL_MAX_CONTEXT || first === undefined || last === undefined) {
    return points;
  }
  const keep = new Set([0, points.length - 1]);
  let at = 0;
  for (const resetMs of resets.slice(-100)) {
    while (at < points.length && (points[at]?.atMs ?? 0) < resetMs) at += 1;
    if (at > 0) keep.add(at - 1);
    if (at < points.length) keep.add(at);
  }
  const bins = AGENT_TRAIL_MAX_CONTEXT - keep.size;
  const span = Math.max(1, last.atMs - first.atMs + 1);
  const peaks = new Map<number, number>();
  points.forEach((point, index) => {
    const slot = Math.floor(((point.atMs - first.atMs) * bins) / span);
    const best = peaks.get(slot);
    if (best === undefined || point.used >= (points[best]?.used ?? 0)) peaks.set(slot, index);
  });
  for (const index of peaks.values()) keep.add(index);
  return points.filter((_point, index) => keep.has(index));
}
