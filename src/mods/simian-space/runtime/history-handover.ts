import { parseDayJsonText, serializeDayRecordBounded } from '../model/history/record.ts';
import { HISTORY_SCHEMA_VERSION, type HistoryDayRecord } from '../model/history/types.ts';

/** A build with another version of the record has a key of its own, and leaves this one alone. */
const KEY = `simianSpaceUnsavedHistory${HISTORY_SCHEMA_VERSION}`;

/**
 * Hands the days that are not in the files yet to the next build or opening. A reload tells
 * nobody, and closing leaves no time for a write, but the script engine outlives both. Left are
 * texts as in the files, never an object that would keep an old build in memory.
 */
export class HistoryHandover {
  /** What an earlier recorder left. */
  readonly taken: readonly HistoryDayRecord[];
  private readonly engine: object;
  private mine: readonly string[] = [];

  constructor(engine: object) {
    this.engine = engine;
    this.taken = readDays(Reflect.get(engine, KEY));
    Reflect.set(engine, KEY, this.mine);
  }

  /** Replaces what this recorder leaves, unless a later one has taken over. */
  leave(days: readonly HistoryDayRecord[]): void {
    if (Reflect.get(this.engine, KEY) !== this.mine) return;
    // The limit is for files: after a long failure there may be more, and all of it is wanted.
    this.mine = days.map((day) => serializeDayRecordBounded(day, Infinity).text);
    Reflect.set(this.engine, KEY, this.mine);
  }
}

function readDays(left: unknown): readonly HistoryDayRecord[] {
  if (!Array.isArray(left)) return [];
  return left.flatMap((text: unknown) => {
    const day = typeof text === 'string' ? parseDayJsonText(text) : null;
    return day === null ? [] : [day];
  });
}
