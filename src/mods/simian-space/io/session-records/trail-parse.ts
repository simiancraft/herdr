/** Strict parser of the numbers-only lines `AGENT_TRAIL_SH_SCRIPT` prints. */

import { isNonNegativeSafeInt, isPositiveSafeInt } from '../../model/guards.ts';
import type { TrailContextPoint } from '../../model/session/trail.ts';
import { isValidEpochMs } from '../../model/time.ts';

type TrailPart = Omit<TrailSums, 'helpers'>;

export interface TrailSums {
  readonly written: number;
  readonly readNew: number;
  readonly readCached: number;
  readonly toolCalls: number;
  /** The part of these sums that is the helpers'; unset where they had none. */
  readonly helpers?: TrailPart;
}

/** What one run found in one stretch of one file, keyed by each bucket's start. */
export interface TrailPiece {
  readonly context: readonly TrailContextPoint[];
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
  /** 1 written, 2 new input, 4 cached input. */
  readonly flags: number;
  readonly sessionStartMs: number | null;
  /** For the line of Claude Code helpers: when a record left out was last written, if any was. */
  readonly knownFromMs: number | null;
  readonly contextLimit: number | null;
  /** Lines no later run reads again. */
  readonly done: TrailPiece;
  /** Lines the next run reads again, so this part replaces the last one. */
  readonly tail: TrailPiece;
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

const FILE_LINE_RE = /^F(?: (?:-|[0-9][0-9:,]*)){18}$/;

export function parseTrailStdout(stdout: string): ParsedTrailRun {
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
    const file = parseFile(parts);
    if (!isPositiveSafeInt(pid) || file === null) continue;
    const list = files.get(pid);
    if (list === undefined) files.set(pid, [file]);
    else list.push(file);
  }
  return { nowMs, files, unmatched, unread };
}

function parseFile(parts: readonly string[]): ParsedTrailFile | null {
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
  };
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

function parsePiece(context?: string, resets?: string, buckets?: string): TrailPiece {
  const sums = new Map<number, TrailSums>();
  for (const [from = 0, ...row] of rows(buckets, 5, 9)) {
    const all = part(row);
    sums.set(from, row.length > 4 ? { ...all, helpers: part(row.slice(4)) } : all);
  }
  return {
    context: rows(context, 2).map(([atMs = 0, used = 0]) => ({ atMs, used })),
    resets: rows(resets, 1).map(([atMs = 0]) => atMs),
    buckets: sums,
  };
}

function part([written = 0, readNew = 0, readCached = 0, toolCalls = 0]: readonly number[]) {
  return { written, readNew, readCached, toolCalls };
}
