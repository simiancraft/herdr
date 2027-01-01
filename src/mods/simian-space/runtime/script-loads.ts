import type { Context } from 'gpui-kit';
import type { LoadRecord, MemoryReading } from '../model/format/loads.ts';
import { isRecord } from '../model/guards.ts';
import { isValidEpochMs } from '../model/time.ts';

const LOADS_KEY = 'simianSpaceLoads';
const MEGABYTE = 1024 * 1024;
const MOST_MEGABYTES = 512;

/** One build is one load, however many views it opens. */
let loadOfThisBuild: LoadRecord | null = null;

/**
 * The loads of Simian Space in this script engine, and the last reading of the memory left in it.
 * Herdr keeps one engine per window across reloads of a mod, and makes a new one, without the
 * count, when it restarts the mods.
 */
export class ScriptLoads {
  readonly record: LoadRecord;
  memory: MemoryReading | null = null;

  constructor() {
    loadOfThisBuild ??= countLoad(globalThis, Date.now());
    this.record = loadOfThisBuild;
  }

  /** Only on a press: the large buffers it asks for must never come from a timer or a render. */
  measure(cx: Context): void {
    this.memory = { ...memoryLeft(engineGrants), atMs: Date.now() };
    cx.notify();
  }
}

/** Adds one to the count an earlier build left on `engine`, or starts a count there. */
export function countLoad(engine: object, nowMs: number): LoadRecord {
  const before = readRecord(Reflect.get(engine, LOADS_KEY));
  const record: LoadRecord = {
    count: (before?.count ?? 0) + 1,
    firstAtMs: before?.firstAtMs ?? nowMs,
    lastAtMs: nowMs,
  };
  Reflect.set(engine, LOADS_KEY, record);
  return record;
}

/** The largest buffer `grants` still allows, to 1 MB. At most ten tries, one buffer at a time. */
export function memoryLeft(grants: (megabytes: number) => boolean): Omit<MemoryReading, 'atMs'> {
  if (grants(MOST_MEGABYTES)) return { megabytes: MOST_MEGABYTES, atLeast: true };
  let granted = 0;
  let refused = MOST_MEGABYTES;
  while (refused - granted > 1) {
    const middle = (granted + refused) / 2;
    if (grants(middle)) granted = middle;
    else refused = middle;
  }
  return { megabytes: granted, atLeast: false };
}

function engineGrants(megabytes: number): boolean {
  try {
    return new ArrayBuffer(megabytes * MEGABYTE).byteLength > 0;
  } catch {
    return false;
  }
}

function readRecord(value: unknown): LoadRecord | null {
  if (!isRecord(value)) return null;
  const { count, firstAtMs, lastAtMs } = value;
  if (!(typeof count === 'number' && Number.isSafeInteger(count)) || count < 1) return null;
  if (!(isValidEpochMs(firstAtMs) && isValidEpochMs(lastAtMs))) return null;
  return { count, firstAtMs, lastAtMs };
}
