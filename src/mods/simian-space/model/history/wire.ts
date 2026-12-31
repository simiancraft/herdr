/**
 * Compact `version: 2` JSON wire encoder and `version: 1 | 2` wire decoder
 * for `HistoryDayRecord`.
 *
 * `version: 2` stores distinct agents once per file (`agents`), initial span-start
 * sightings parallel to `spans` (`spanStates`), and transitions as compact tuples
 * (`changes`), while keeping `version: 1` object files readable without loss.
 * Imports ONLY from `model/`.
 */

import { isNonNegativeSafeInt, isRecord } from '../guards.ts';
import { isValidEpochMs } from '../time.ts';
import {
  formatHistoryAgentKey,
  HISTORY_SCHEMA_VERSION,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryAgentState,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
} from './types.ts';

type WireStateCode = 'w' | 'b' | 'd' | 'i' | 'e' | 'u';
type WireAgentTuple = readonly [string | null, string, number | null];
type WireSpanStateTuple =
  readonly [number, WireStateCode] | readonly [number, WireStateCode, number];
type WireChangeTuple =
  | readonly [number, number, WireStateCode | null, WireStateCode]
  | readonly [number, number, WireStateCode | null, WireStateCode, number];

/** Serializes a normalized `HistoryDayRecord` in compact `version: 2` wire JSON. */
export function stringifyWireRecord(record: HistoryDayRecord): string {
  const afterwards = record.readAfterwards;
  const agentsTable: WireAgentTuple[] = [];
  const agentIndexByKey = new Map<string, number>();

  const indexOfAgent = (agent: HistoryAgentKey): number => {
    const key = formatHistoryAgentKey(agent);
    const existing = agentIndexByKey.get(key);
    if (existing !== undefined) return existing;
    const idx = agentsTable.length;
    agentsTable.push([agent.machine, agent.terminal, agent.startMs]);
    agentIndexByKey.set(key, idx);
    return idx;
  };

  const spanIndexByStart = new Map<number, number>();
  const spanStates: WireSpanStateTuple[][] = [];
  const seenAtSpanStart: Set<number>[] = [];
  for (let i = 0; i < record.spans.length; i += 1) {
    const span = record.spans[i];
    if (span !== undefined && !spanIndexByStart.has(span.startMs)) {
      spanIndexByStart.set(span.startMs, i);
    }
    spanStates.push([]);
    seenAtSpanStart.push(new Set<number>());
  }

  const wireChanges: WireChangeTuple[] = [];
  for (const c of record.changes) {
    const agentIdx = indexOfAgent(c.agent);
    const spanIdx = c.from === null ? spanIndexByStart.get(c.atMs) : undefined;
    const seen = spanIdx !== undefined ? seenAtSpanStart[spanIdx] : undefined;
    const stateBucket = spanIdx !== undefined ? spanStates[spanIdx] : undefined;
    if (seen !== undefined && stateBucket !== undefined && !seen.has(agentIdx)) {
      seen.add(agentIdx);
      const code = encodeAgentState(c.to);
      stateBucket.push(c.turn === null ? [agentIdx, code] : [agentIdx, code, c.turn]);
    } else {
      const fromCode = c.from === null ? null : encodeAgentState(c.from);
      const toCode = encodeAgentState(c.to);
      wireChanges.push(
        c.turn === null
          ? [c.atMs, agentIdx, fromCode, toCode]
          : [c.atMs, agentIdx, fromCode, toCode, c.turn],
      );
    }
  }

  return JSON.stringify({
    version: HISTORY_SCHEMA_VERSION,
    date: record.date,
    spans: record.spans.map((s) => [s.startMs, s.endMs]),
    agents: agentsTable,
    spanStates,
    changes: wireChanges,
    boardHours: record.boardHours.map((b) => {
      const phasesObj: Record<string, number> = {};
      const sortedPhaseIds = [...b.phases.keys()].sort();
      for (const phaseId of sortedPhaseIds) {
        const count = b.phases.get(phaseId);
        if (count !== undefined) {
          Object.defineProperty(phasesObj, phaseId, {
            value: count,
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
      return {
        b: b.boardKey,
        h: b.hourMs,
        r: b.recordedAtMs,
        p: phasesObj,
      };
    }),
    ...(afterwards !== undefined && afterwards.length > 0
      ? {
          readAfterwards: afterwards.map((r) => ({
            m: r.machine,
            sw: r.software,
            st: r.state,
            t: r.terminal,
            s: r.startMs,
            ra: r.recordAtMs,
            ...(r.readFromMs !== undefined && r.readFromMs > r.recordAtMs
              ? { rf: r.readFromMs }
              : {}),
            la: r.lastAtMs,
            turns: r.turns.map((turn) =>
              turn.durationMs === null ? [turn.atMs] : [turn.atMs, turn.durationMs],
            ),
            q: r.questions,
          })),
        }
      : {}),
    ...(record.talks !== undefined && record.talks.length > 0
      ? {
          talks: record.talks.map((talk) => ({
            at: talk.atMs,
            from: talk.from,
            to: talk.to,
          })),
        }
      : {}),
  });
}

/** Parses `spans`, `agents`, `spanStates`, and `changes` from a `version: 1` or `version: 2` object. */
export function parseWireSpansAndChanges(
  raw: Record<string, unknown>,
  parseSafeId: (value: unknown, maxLen: number) => string | null,
): { readonly spans: HistoryCoverageSpan[]; readonly changes: HistoryAgentChange[] } | null {
  if (!(Array.isArray(raw.spans) && Array.isArray(raw.changes))) {
    return null;
  }
  if (raw.version === HISTORY_SCHEMA_VERSION) {
    if (raw.agents !== undefined && !Array.isArray(raw.agents)) return null;
    if (raw.spanStates !== undefined && !Array.isArray(raw.spanStates)) return null;
  }

  const agentsTable: Array<HistoryAgentKey | null> = [];
  if (raw.version === HISTORY_SCHEMA_VERSION && Array.isArray(raw.agents)) {
    for (const item of raw.agents) {
      agentsTable.push(parseAgentTuple(item, parseSafeId));
    }
  }

  const rawSpanStates =
    raw.version === HISTORY_SCHEMA_VERSION && Array.isArray(raw.spanStates)
      ? raw.spanStates
      : undefined;

  const spans: HistoryCoverageSpan[] = [];
  const changes: HistoryAgentChange[] = [];

  for (let i = 0; i < raw.spans.length; i += 1) {
    const parsedSpan = parseSpan(raw.spans[i]);
    if (parsedSpan === null) continue;
    spans.push(parsedSpan);
    const stateList = rawSpanStates?.[i];
    if (Array.isArray(stateList)) {
      for (const entry of stateList) {
        const sighting = parseSpanStateEntry(entry, parsedSpan.startMs, agentsTable);
        if (sighting !== null) {
          changes.push(sighting);
        }
      }
    }
  }

  for (const item of raw.changes) {
    const parsed =
      raw.version === HISTORY_SCHEMA_VERSION && Array.isArray(item)
        ? parseChangeTuple(item, agentsTable)
        : parseLegacyChange(item, parseSafeId);
    if (parsed !== null) {
      changes.push(parsed);
    }
  }

  return { spans, changes };
}

function encodeAgentState(state: HistoryAgentState): WireStateCode {
  switch (state) {
    case 'working':
      return 'w';
    case 'blocked':
      return 'b';
    case 'done':
      return 'd';
    case 'idle':
      return 'i';
    case 'error':
      return 'e';
    case 'unknown':
      return 'u';
  }
}

function decodeAgentState(raw: unknown): HistoryAgentState | null {
  switch (raw) {
    case 'w':
    case 'working':
      return 'working';
    case 'b':
    case 'blocked':
      return 'blocked';
    case 'd':
    case 'done':
      return 'done';
    case 'i':
    case 'idle':
      return 'idle';
    case 'e':
    case 'error':
      return 'error';
    case 'u':
    case 'unknown':
      return 'unknown';
    default:
      return null;
  }
}

function parseSpan(raw: unknown): HistoryCoverageSpan | null {
  if (Array.isArray(raw) && raw.length === 2) {
    const startMs = raw[0];
    const endMs = raw[1];
    if (isValidEpochMs(startMs) && isValidEpochMs(endMs) && endMs >= startMs) {
      return { startMs, endMs };
    }
    return null;
  }
  if (isRecord(raw) && isValidEpochMs(raw.startMs) && isValidEpochMs(raw.endMs)) {
    if (raw.endMs >= raw.startMs) {
      return { startMs: raw.startMs, endMs: raw.endMs };
    }
  }
  return null;
}

function parseAgentTuple(
  raw: unknown,
  parseSafeId: (value: unknown, maxLen: number) => string | null,
): HistoryAgentKey | null {
  if (!Array.isArray(raw) || (raw.length !== 2 && raw.length !== 3)) return null;
  let machine: string | null = null;
  if (raw[0] !== null && raw[0] !== undefined) {
    machine = parseSafeId(raw[0], 64);
    if (machine === null) return null;
  }
  const terminal = parseSafeId(raw[1], 64);
  if (terminal === null) return null;
  let startMs: number | null = null;
  if (raw[2] !== null && raw[2] !== undefined) {
    if (!isValidEpochMs(raw[2])) return null;
    startMs = raw[2];
  }
  return { machine, terminal, startMs };
}

function parseSpanStateEntry(
  raw: unknown,
  spanStartMs: number,
  agentsTable: ReadonlyArray<HistoryAgentKey | null>,
): HistoryAgentChange | null {
  if (!Array.isArray(raw) || (raw.length !== 2 && raw.length !== 3)) return null;
  const idx = raw[0];
  if (!isNonNegativeSafeInt(idx) || idx >= agentsTable.length) return null;
  const agent = agentsTable[idx] ?? null;
  if (agent === null) return null;
  const to = decodeAgentState(raw[1]);
  if (to === null) return null;
  let turn: number | null = null;
  if (raw.length === 3 && raw[2] !== null && raw[2] !== undefined) {
    if (!isNonNegativeSafeInt(raw[2])) return null;
    turn = raw[2];
  }
  return { atMs: spanStartMs, agent, from: null, to, turn };
}

function parseChangeTuple(
  raw: readonly unknown[],
  agentsTable: ReadonlyArray<HistoryAgentKey | null>,
): HistoryAgentChange | null {
  if (raw.length !== 4 && raw.length !== 5) return null;
  const atMs = raw[0];
  const idx = raw[1];
  if (!(isValidEpochMs(atMs) && isNonNegativeSafeInt(idx)) || idx >= agentsTable.length) {
    return null;
  }
  const agent = agentsTable[idx] ?? null;
  if (agent === null) return null;

  let from: HistoryAgentState | null = null;
  if (raw[2] !== null && raw[2] !== undefined) {
    from = decodeAgentState(raw[2]);
    if (from === null) return null;
  }
  const to = decodeAgentState(raw[3]);
  if (to === null) return null;

  let turn: number | null = null;
  if (raw.length === 5 && raw[4] !== null && raw[4] !== undefined) {
    if (!isNonNegativeSafeInt(raw[4])) return null;
    turn = raw[4];
  }
  return { atMs, agent, from, to, turn };
}

function parseLegacyChange(
  raw: unknown,
  parseSafeId: (value: unknown, maxLen: number) => string | null,
): HistoryAgentChange | null {
  if (!isRecord(raw)) return null;
  const atMs = raw.at;
  if (!isValidEpochMs(atMs)) return null;

  let machine: string | null;
  if (raw.m === null || raw.m === undefined) {
    machine = null;
  } else {
    machine = parseSafeId(raw.m, 64);
    if (machine === null) return null;
  }
  const terminal = parseSafeId(raw.t, 64);
  if (terminal === null) return null;

  let startMs: number | null;
  if (raw.s === null || raw.s === undefined) {
    startMs = null;
  } else if (isValidEpochMs(raw.s)) {
    startMs = raw.s;
  } else {
    return null;
  }

  let from: HistoryAgentState | null;
  if (raw.from === null || raw.from === undefined) {
    from = null;
  } else {
    from = decodeAgentState(raw.from);
    if (from === null) return null;
  }
  const to = decodeAgentState(raw.to);
  if (to === null) return null;

  let turn: number | null;
  if (raw.turn === null || raw.turn === undefined) {
    turn = null;
  } else if (isNonNegativeSafeInt(raw.turn)) {
    turn = raw.turn;
  } else {
    return null;
  }

  return { atMs, agent: { machine, terminal, startMs }, from, to, turn };
}
