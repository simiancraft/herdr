/** Made-up agents and looks at them for the tests of Latest. */

import type {
  HistoryAgentKey,
  HistoryDayRecord,
} from '../../../../../src/mods/simian-space/model/history/types.ts';
import { buildLatest } from '../../../../../src/mods/simian-space/model/latest/build.ts';
import type {
  LatestAgentNow,
  LatestInput,
  LatestRow,
  StateRow,
} from '../../../../../src/mods/simian-space/model/latest/types.ts';
import { localMs } from '../activity/fixtures.ts';

/** A time on the made-up day, as `at(10, 30)`. */
export function at(hour: number, min = 0, sec = 0): number {
  return localMs(2026, 6, 15, hour, min, sec);
}

export function agentNow(
  agent: HistoryAgentKey,
  fields: Partial<LatestAgentNow> = {},
): LatestAgentNow {
  const address = agent.machine === null ? agent.terminal : `${agent.machine}/${agent.terminal}`;
  return {
    id: `body:${address}`,
    address,
    createdMs: agent.startMs,
    label: `name-${agent.terminal}`,
    machineName: agent.machine ?? 'This computer',
    systemId: 'system:harbor',
    systemName: 'Harbor',
    status: 'working',
    sinceMs: null,
    blockedRequest: null,
    currentTask: null,
    ...fields,
  };
}

export function latestOf(days: readonly HistoryDayRecord[], fields: Partial<LatestInput> = {}) {
  return buildLatest({
    days,
    talks: [],
    agents: [],
    memory: new Map(),
    fromMs: at(0),
    nowMs: at(13),
    lastVisitMs: null,
    ...fields,
  });
}

export function stateRows(rows: readonly LatestRow[]): readonly StateRow[] {
  return rows.filter((row) => row.kind !== 'wrote');
}

/** `kind@10:30` per row, to compare a whole list at once. */
export function inShort(rows: readonly LatestRow[]): readonly string[] {
  return rows.map((row) => {
    const time = new Date(row.atMs);
    const two = (n: number) => String(n).padStart(2, '0');
    return `${row.kind}@${two(time.getHours())}:${two(time.getMinutes())}`;
  });
}
