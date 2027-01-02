/** Strict parser of the numbers-only lines `AGENT_TRAIL_SH_SCRIPT` prints. */

import { isNonNegativeSafeInt, isPositiveSafeInt } from '../../model/guards.ts';
import type { TrailContext, TrailPullRequests } from '../../model/session/trail.ts';
import { isValidEpochMs } from '../../model/time.ts';

type TrailPart = Omit<TrailSums, 'silent' | 'helpers'>;

export interface TrailSums {
  readonly written: number;
  readonly readNew: number;
  readonly readCached: number;
  readonly toolCalls: number;
  /** How many answers do not say what they read, so that it is missing above. */
  readonly silent: number;
  /** The part of these sums that is the helpers'; unset where they had none. */
  readonly helpers?: TrailPart;
}

/** What one run found in one stretch of one file, keyed by each bucket's start. */
export interface TrailPiece {
  readonly context: TrailContext;
  readonly resets: readonly number[];
  readonly buckets: ReadonlyMap<number, TrailSums>;
}

export interface ParsedTrailFile {
  /** Device and inode number, `device:inode`; kept as text, since they may pass 2^53. */
  readonly id: string;
  /** The time of the line at `offset`, by which the next run knows the file again. */
  readonly markMs: number | null;
  /** Where the next run goes on: a byte, or a time in the one line for Claude Code helpers. */
  readonly offset: number;
  readonly size: number;
  readonly helper: boolean;
  /** True when earlier readings of this file must be dropped. */
  readonly anew: boolean;
  /** 1 written, 2 new input, 4 cached input, 8 more pull requests than are kept. */
  readonly flags: number;
  readonly sessionStartMs: number | null;
  /** For the line of Claude Code helpers: when a record left out was last written, if any was. */
  readonly knownFromMs: number | null;
  readonly contextLimit: number | null;
  /** Lines no later run reads again. */
  readonly done: TrailPiece;
  /** Lines the next run reads again, so this part replaces the last one. */
  readonly tail: TrailPiece;
  /** All of the record, not only what this run added; null where the software notes none. */
  /** Whether some are missing is in `flags`, which are joined over all runs. */
  readonly pullRequests: Omit<TrailPullRequests, 'atLeast'> | null;
  /** Where the lines of those pull requests start, for the next run to read again. */
  readonly linkOffsets: readonly number[];
}

export interface ParsedTrailRun {
  /** The reading machine's clock. */
  readonly nowMs: number | null;
  readonly files: ReadonlyMap<number, readonly ParsedTrailFile[]>;
  /** Pids with no readable session record. */
  readonly unmatched: ReadonlySet<number>;
  /** Pids whose record this run did not get to. */
  readonly unread: ReadonlySet<number>;
}

const FILE_LINE_RE = /^F(?: (?:-|[0-9][0-9:,]*)){21}$/;

/**
 * `repositories` must be the very list this run was given: positions are turned into names here
 * and go no further.
 */
export function parseTrailStdout(
  stdout: string,
  repositories: readonly string[] = [],
): ParsedTrailRun {
  const steps = parseTrailParts(stdout, repositories);
  let step = steps.next();
  while (step.done !== true) step = steps.next();
  return step.value;
}

/** The same with a break after each file: eight agents of some weeks are too much for one turn. */
export function* parseTrailParts(
  stdout: string,
  repositories: readonly string[],
): Generator<undefined, ParsedTrailRun> {
  let nowMs: number | null = null;
  const files = new Map<number, ParsedTrailFile[]>();
  const unmatched = new Set<number>();
  const unread = new Set<number>();
  for (const line of stdout.split(/\r?\n/)) {
    const short = /^([CNW]) (\d+)$/.exec(line);
    if (short !== null) {
      const value = Number(short[2]);
      if (short[1] === 'C') nowMs = isValidEpochMs(value) ? value : null;
      else if (short[1] === 'N') unmatched.add(value);
      else unread.add(value);
      continue;
    }
    if (!FILE_LINE_RE.test(line)) continue;
    const parts = line.split(' ');
    const pid = Number(parts[1]);
    const file = parseFile(parts, repositories);
    if (!isPositiveSafeInt(pid) || file === null) continue;
    const list = files.get(pid);
    if (list === undefined) files.set(pid, [file]);
    else list.push(file);
    yield undefined;
  }
  return { nowMs, files, unmatched, unread };
}

function parseFile(
  parts: readonly string[],
  repositories: readonly string[],
): ParsedTrailFile | null {
  const id = `${parts[2]}:${parts[3]}`;
  const [offset, size, helper, anew, flags] = parts.slice(5, 10).map(Number);
  if (
    !(
      /^\d+:\d+$/.test(id) &&
      isNonNegativeSafeInt(offset) &&
      isNonNegativeSafeInt(size) &&
      isNonNegativeSafeInt(flags)
    )
  ) {
    return null;
  }
  const limit = optional(parts[12]);
  return {
    id,
    markMs: optional(parts[4]),
    offset,
    size,
    helper: helper === 1,
    anew: anew === 1,
    flags,
    sessionStartMs: optional(parts[10]),
    knownFromMs: optional(parts[11]),
    contextLimit: isPositiveSafeInt(limit) ? limit : null,
    done: parsePiece(parts[13], parts[14], parts[15]),
    tail: parsePiece(parts[16], parts[17], parts[18]),
    pullRequests: parsePullRequests(parts[19], optional(parts[20]), repositories),
    linkOffsets: rows(parts[21], 1).flat(),
  };
}

function parsePullRequests(
  known: string | undefined,
  elsewhere: number | null,
  repositories: readonly string[],
): ParsedTrailFile['pullRequests'] {
  if (elsewhere === null) return null;
  const links = rows(known, 3).flatMap(([position = -1, number = 0, firstMs = 0]) => {
    const repository = repositories[position];
    return repository === undefined ? [] : [{ repository, number, firstMs }];
  });
  return { links, elsewhere };
}

function optional(raw: string | undefined): number | null {
  if (raw === undefined || raw === '-') return null;
  const value = Number(raw);
  return isNonNegativeSafeInt(value) ? value : null;
}

function rows(raw: string | undefined, ...widths: readonly number[]): number[][] {
  if (raw === undefined || raw === '-') return [];
  return raw
    .split(',')
    .map((row) => row.split(':').map(Number))
    .filter((row) => widths.includes(row.length) && row.every(isNonNegativeSafeInt));
}

/** `rows` of two, without an array for each of some thousand. */
function parseContext(raw: string | undefined): TrailContext {
  const moments = raw === undefined || raw === '-' ? [] : raw.split(',');
  const atMs = new Float64Array(moments.length);
  const used = new Float64Array(moments.length);
  let count = 0;
  for (const moment of moments) {
    const cut = moment.indexOf(':');
    const ms = Number(moment.slice(0, cut));
    const tokens = Number(moment.slice(cut + 1));
    if (cut < 1 || !isNonNegativeSafeInt(ms) || !isNonNegativeSafeInt(tokens)) continue;
    atMs[count] = ms;
    used[count] = tokens;
    count += 1;
  }
  return count === moments.length
    ? { atMs, used }
    : { atMs: atMs.slice(0, count), used: used.slice(0, count) };
}

function parsePiece(context?: string, resets?: string, buckets?: string): TrailPiece {
  const sums = new Map<number, TrailSums>();
  for (const [from = 0, ...row] of rows(buckets, 5, 6, 9, 10)) {
    const silent = row.length % 4 === 1 ? (row.pop() ?? 0) : 0;
    const all = { ...part(row), silent };
    sums.set(from, row.length > 4 ? { ...all, helpers: part(row.slice(4)) } : all);
  }
  return {
    context: parseContext(context),
    resets: rows(resets, 1).map(([atMs = 0]) => atMs),
    buckets: sums,
  };
}

function part([written = 0, readNew = 0, readCached = 0, toolCalls = 0]: readonly number[]) {
  return { written, readNew, readCached, toolCalls };
}
