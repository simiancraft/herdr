/**
 * Words for the loads card in Settings, Data: how often Simian Space was loaded since Herdr
 * started its mods, when it was last loaded, and how much script memory is left.
 */

import { formatActivityDay } from './activity.ts';
import { formatAgeAgo, formatClock } from './time.ts';

export const MEASURE_MEMORY_ID = 'settings-data-measure-memory';
export const MEASURE_MEMORY_LABEL = 'Measure';

/** Counted from the first load after Herdr started its mods; every later build adds one. */
export interface LoadRecord {
  readonly count: number;
  readonly firstAtMs: number;
  readonly lastAtMs: number;
}

/** `atLeast`: the search ended at its upper limit, so there may be more. */
export interface MemoryReading {
  readonly megabytes: number;
  readonly atLeast: boolean;
  readonly atMs: number;
}

export function loadCountText(record: LoadRecord, nowMs: number): string {
  const first = momentText(record.firstAtMs, nowMs);
  return record.count === 1
    ? `Loaded once since Herdr started its mods, ${first}`
    : `Loaded ${record.count} times since Herdr started its mods, first ${first}`;
}

export function lastLoadText(record: LoadRecord, nowMs: number): string {
  const ago = formatAgeAgo(record.lastAtMs, nowMs);
  const last = `Last loaded ${momentText(record.lastAtMs, nowMs)}`;
  return ago === null ? last : `${last}, ${ago}`;
}

export function memoryLeftText(reading: MemoryReading | null, nowMs: number): string {
  if (reading === null) return 'Script memory left: not measured';
  return `Script memory left: ${amountText(reading)} for all mods of this window, measured ${momentText(reading.atMs, nowMs)}`;
}

function amountText(reading: MemoryReading): string {
  if (reading.megabytes === 0) return 'less than 1 MB';
  return `${reading.atLeast ? 'at least ' : ''}${reading.megabytes} MB`;
}

/** `at 15:10`, `yesterday at 22:15`, or `on Dec 30 at 22:15`. */
function momentText(atMs: number, nowMs: number): string {
  const day = formatActivityDay(atMs, nowMs);
  const clock = `at ${formatClock(atMs)}`;
  if (day === 'Today') return clock;
  return day === 'Yesterday' ? `yesterday ${clock}` : `on ${day} ${clock}`;
}
