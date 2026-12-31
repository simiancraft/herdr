/** Made-up agents, days, and factories for the Activity tests. */

import type { ActivityAgentNow } from '../../../../../src/mods/simian-space/model/activity/types.ts';
import { formatLocalDateKey } from '../../../../../src/mods/simian-space/model/history/time.ts';
import {
  HISTORY_SCHEMA_VERSION,
  type HistoryAfterwardsRecord,
  type HistoryAgentChange,
  type HistoryAgentKey,
  type HistoryAgentState,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
} from '../../../../../src/mods/simian-space/model/history/types.ts';
import type {
  RepositoryActivity,
  RepositoryMoment,
} from '../../../../../src/mods/simian-space/model/types.ts';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

type NowFields = Partial<
  Pick<ActivityAgentNow, 'status' | 'sinceMs' | 'blockedRequest' | 'blockedKind'>
>;

export function localMs(year: number, month: number, date: number, hour = 0, min = 0, sec = 0) {
  return new Date(year, month - 1, date, hour, min, sec, 0).getTime();
}

export function agentKey(terminal: string, startMs: number, machine: string | null = null) {
  return { machine, terminal, startMs } satisfies HistoryAgentKey;
}

export function change(
  atMs: number,
  agent: HistoryAgentKey,
  from: HistoryAgentState | null,
  to: HistoryAgentState,
  turn: number | null = null,
): HistoryAgentChange {
  return { atMs, agent, from, to, turn };
}

/** One stored day; the date follows the first span, change, or turn. */
export function day(
  spans: readonly HistoryCoverageSpan[],
  changes: readonly HistoryAgentChange[],
  readAfterwards?: readonly HistoryAfterwardsRecord[],
): HistoryDayRecord {
  const first = spans[0]?.startMs ?? changes[0]?.atMs ?? readAfterwards?.[0]?.recordAtMs ?? 0;
  return {
    version: HISTORY_SCHEMA_VERSION,
    date: formatLocalDateKey(first),
    spans,
    changes,
    boardHours: [],
    ...(readAfterwards !== undefined ? { readAfterwards } : {}),
  };
}

export function afterwards(
  agent: HistoryAgentKey | null,
  turnTimes: readonly number[],
  machine: string | null = null,
): HistoryAfterwardsRecord {
  const first = turnTimes[0] ?? 0;
  return {
    machine: agent?.machine ?? machine,
    software: 'claude-code',
    state: agent === null ? 'ended' : 'live',
    terminal: agent?.terminal ?? null,
    startMs: agent?.startMs ?? null,
    recordAtMs: first - HOUR,
    lastAtMs: turnTimes[turnTimes.length - 1] ?? first,
    turns: turnTimes.map((atMs) => ({ atMs, durationMs: null })),
    questions: [],
  };
}

export function agentNow(
  agent: HistoryAgentKey,
  label: string,
  fields: NowFields = {},
): ActivityAgentNow {
  const address = agent.machine === null ? agent.terminal : `${agent.machine}/${agent.terminal}`;
  return {
    id: `body:${address}`,
    address,
    createdMs: agent.startMs,
    label,
    machineName: agent.machine ?? 'This computer',
    status: fields.status ?? 'idle',
    sinceMs: fields.sinceMs ?? null,
    blockedKind: fields.blockedKind ?? null,
    blockedRequest: fields.blockedRequest ?? null,
  };
}

export function moment(
  kind: RepositoryMoment['kind'],
  atMs: number,
  number: number,
  title = `Change ${number}`,
): RepositoryMoment {
  const path = kind === 'merged-pull-request' ? 'pull' : 'issues';
  return {
    kind,
    atMs,
    repository: 'example-org/demo',
    number,
    title,
    url: `https://github.com/example-org/demo/${path}/${number}`,
  };
}

export function activity(
  readAt: number,
  moments?: readonly RepositoryMoment[],
  olderLeftOut = false,
): RepositoryActivity {
  const merged = Array.from({ length: 14 }, () => 0);
  const closed = Array.from({ length: 14 }, () => 0);
  for (const item of moments ?? []) {
    const index = 13 - Math.round((dayStart(readAt) - dayStart(item.atMs)) / (24 * HOUR));
    const list = item.kind === 'merged-pull-request' ? merged : closed;
    list[index] = (list[index] ?? 0) + 1;
  }
  return {
    merged,
    closed,
    readAt,
    latest: moments?.[0]?.atMs ?? null,
    ...(moments !== undefined ? { moments: { items: moments, olderLeftOut } } : {}),
  };
}

function dayStart(atMs: number): number {
  const date = new Date(atMs);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}
