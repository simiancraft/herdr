/** Adds what successive runs read of one agent's files into the trail a view shows. Pure. */

import {
  type AgentTrail,
  TRAIL_MAX_RESETS,
  type TrailBucket,
  type TrailContext,
} from '../../model/session/trail.ts';
import type { ParsedTrailFile, TrailPiece, TrailSums } from './trail-parse.ts';
import {
  AGENT_TRAIL_COARSE_STRETCHES_MS,
  AGENT_TRAIL_FINE_STRETCH_MS,
  AGENT_TRAIL_MAX_COARSE,
  AGENT_TRAIL_MAX_CONTEXT,
  AGENT_TRAIL_MAX_SPAN_MS,
  AGENT_TRAIL_RESET_ECHO_MS,
} from './trail-script.ts';

const FIVE_MS = 300_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const NO_CONTEXT: TrailContext = { atMs: [], used: [] };
const EMPTY_PIECE: TrailPiece = { context: NO_CONTEXT, resets: [], buckets: new Map() };
const NOTHING: TrailSums = { written: 0, readNew: 0, readCached: 0, toolCalls: 0, silent: 0 };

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
    own.knownFromMs ?? own.done.context.atMs[0] ?? own.tail.context.atMs[0] ?? null;
  if (readFromMs === null) return null;
  const all = [...files.values()];
  const sum = addPieces(all.flatMap((file) => [file.done, file.tail]));
  const flags = all.reduce((bits, file) => bits | file.flags, 0);
  // A record stamped at this very moment still falls inside the last stretch.
  const untilMs = Math.max(nowMs, (sum.context.atMs[sum.context.atMs.length - 1] ?? -1) + 1);
  const fromMs = Math.max(Math.min(readFromMs, untilMs), untilMs - AGENT_TRAIL_MAX_SPAN_MS);
  const helpersFromMs = files.get(HELPERS_ID)?.knownFromMs ?? null;
  return {
    ...(helpersFromMs !== null && helpersFromMs > fromMs ? { helpersFromMs } : {}),
    knownFromMs: fromMs,
    knownUntilMs: untilMs,
    sessionStartMs: own.sessionStartMs,
    contextLimit: own.contextLimit,
    context: since(sum.context, fromMs),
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
    const saysRead = part.silent === 0 || part.readNew + part.readCached > 0;
    buckets.push({
      fromMs: Math.max(start, fromMs),
      toMs: Math.min(next, untilMs),
      written: flags & 1 ? part.written : null,
      readNew: flags & 2 && saysRead ? part.readNew : null,
      readCached: flags & 4 && saysRead ? part.readCached : null,
      toolCalls: part.toolCalls,
      ...(part.silent > 0 ? { readMissing: true } : {}),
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
  into.set(start, {
    ...addParts(before, part),
    silent: before.silent + part.silent,
    ...(helpers === undefined ? {} : { helpers }),
  });
}

function addParts(a: Omit<TrailSums, 'silent'>, b: Omit<TrailSums, 'silent'>) {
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
    .slice(-TRAIL_MAX_RESETS);
  return {
    context: thinContext(joinContext(pieces), resets),
    resets,
    buckets,
  };
}

/** The moments of all pieces in the order of time. */
function joinContext(pieces: readonly TrailPiece[]): TrailContext {
  const parts = pieces.map(({ context }) => context).filter((part) => part.atMs.length > 0);
  const [only = NO_CONTEXT] = parts;
  if (parts.length < 2) return only;
  const length = parts.reduce((sum, part) => sum + part.atMs.length, 0);
  const atMs = new Float64Array(length);
  const used = new Float64Array(length);
  let end = 0;
  let isSorted = true;
  for (const part of parts) {
    isSorted &&= end === 0 || (atMs[end - 1] ?? 0) <= (part.atMs[0] ?? 0);
    atMs.set(part.atMs, end);
    used.set(part.used, end);
    end += part.atMs.length;
  }
  if (isSorted) return { atMs, used };
  const order = Uint32Array.from(atMs, (_ms, place) => place).sort(
    (a, b) => (atMs[a] ?? 0) - (atMs[b] ?? 0) || a - b,
  );
  return {
    atMs: Float64Array.from(order, (place) => atMs[place] ?? 0),
    used: Float64Array.from(order, (place) => used[place] ?? 0),
  };
}

function since(context: TrailContext, fromMs: number): TrailContext {
  const { atMs } = context;
  let first = 0;
  while (first < atMs.length && (atMs[first] ?? 0) < fromMs) first += 1;
  return first === 0 ? context : pick(context, (at) => at >= first);
}

/**
 * The same choice the script makes: both ends, both sides of each reset, and the lowest and the
 * highest moment of each stretch of the clock. Shorter stretches lie within longer ones, so a
 * record that is thinned run after run ends like one that is thinned once. Where resets older than
 * those kept are missing, the line begins at the first that is known.
 */
function thinContext(all: TrailContext, resets: readonly number[]): TrailContext {
  const context = resets.length < TRAIL_MAX_RESETS ? all : since(all, resets[0] ?? 0);
  const { atMs, used } = context;
  const count = atMs.length;
  if (count <= AGENT_TRAIL_MAX_CONTEXT + 2 * resets.length) return context;
  const keep = new Uint8Array(count);
  const fineFromMs = Math.floor(((atMs[count - 1] ?? 0) - DAY_MS) / HOUR_MS) * HOUR_MS;
  const coarseMs = coarseStretch(fineFromMs - (atMs[0] ?? 0));
  let reset = 0;
  let stretch = -1;
  let low = 0;
  let high = 0;
  keep[0] = 1;
  keep[count - 1] = 1;
  for (let at = 0; at < count; at += 1) {
    const ms = atMs[at] ?? 0;
    const resetsBefore = reset;
    while (reset < resets.length && (resets[reset] ?? 0) <= ms) reset += 1;
    if (reset > resetsBefore) {
      keep[at] = 1;
      if (at > 0) keep[at - 1] = 1;
    }
    const size = ms < fineFromMs ? coarseMs : AGENT_TRAIL_FINE_STRETCH_MS;
    const start = ms - (ms % size);
    if (start !== stretch) {
      keep[low] = 1;
      keep[high] = 1;
      stretch = start;
      low = at;
      high = at;
    }
    if ((used[at] ?? 0) < (used[low] ?? 0)) low = at;
    if ((used[at] ?? 0) >= (used[high] ?? 0)) high = at;
  }
  keep[low] = 1;
  keep[high] = 1;
  return pick(context, (at) => keep[at] === 1);
}

function coarseStretch(spanMs: number): number {
  const fits = (ms: number): boolean => spanMs <= ms * AGENT_TRAIL_MAX_COARSE;
  return AGENT_TRAIL_COARSE_STRETCHES_MS.find(fits) ?? spanMs;
}

function pick({ atMs, used }: TrailContext, wanted: (at: number) => boolean): TrailContext {
  const isWanted = (_value: number, at: number): boolean => wanted(at);
  return {
    atMs: Float64Array.from(atMs).filter(isWanted),
    used: Float64Array.from(used).filter(isWanted),
  };
}
