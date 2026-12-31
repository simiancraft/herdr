/**
 * Pure rules for the last visit: the last time the window was visible in Live before the visit
 * that is going on now. A short absence belongs to the same visit, so a glance at another
 * window does not end "since your last visit". Imports ONLY from `model/`.
 */

import { isRecord } from '../guards.ts';
import { isValidEpochMs } from '../time.ts';

const LAST_VISIT_VERSION = 1;

/** Away for at least this long, the next look is a new visit. */
export const VISIT_GAP_MS = 5 * 60_000;

/** What the stored file holds: two times, nothing else. */
export interface VisitRecord {
  /** The latest time the window was visible in Live. */
  readonly seenAtMs: number;
  /** When the visit before this one ended, or null on the first visit. */
  readonly beforeMs: number | null;
}

/** Reads the stored text, or null when it is absent, damaged, or from another version. */
export function parseVisitText(text: string | null): VisitRecord | null {
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.version !== LAST_VISIT_VERSION) return null;
  const { seenAtMs, beforeMs } = raw;
  if (!isValidEpochMs(seenAtMs)) return null;
  if (beforeMs !== null && !isValidEpochMs(beforeMs)) return null;
  return { seenAtMs, beforeMs };
}

export function serializeVisit(record: VisitRecord): string {
  const { seenAtMs, beforeMs } = record;
  return `${JSON.stringify({ version: LAST_VISIT_VERSION, seenAtMs, beforeMs })}\n`;
}

/** The record after the window was seen at `nowMs`: the same visit, or a new one. */
export function seeVisit(record: VisitRecord | null, nowMs: number): VisitRecord {
  if (record === null) return { seenAtMs: nowMs, beforeMs: null };
  if (nowMs - record.seenAtMs >= VISIT_GAP_MS) {
    return { seenAtMs: nowMs, beforeMs: record.seenAtMs };
  }
  // A clock set back never leaves a visit in the future.
  const beforeMs = record.beforeMs !== null && record.beforeMs <= nowMs ? record.beforeMs : null;
  return { seenAtMs: nowMs, beforeMs };
}

/** Joins what two windows of one Herdr home saw: the visit of the later look wins. */
export function joinVisits(own: VisitRecord | null, stored: VisitRecord | null) {
  if (own === null || stored === null) return own ?? stored;
  const [later, earlier] = own.seenAtMs >= stored.seenAtMs ? [own, stored] : [stored, own];
  return { seenAtMs: later.seenAtMs, beforeMs: later.beforeMs ?? earlier.beforeMs };
}
