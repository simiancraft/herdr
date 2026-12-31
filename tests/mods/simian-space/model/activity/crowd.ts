/** Forty-five made-up agents over fourteen days, each changing about every twelve minutes. */

import type { ActivityInput } from '../../../../../src/mods/simian-space/model/activity/types.ts';
import type {
  HistoryAgentChange,
  HistoryAgentState,
  HistoryDayRecord,
} from '../../../../../src/mods/simian-space/model/history/types.ts';
import {
  activity,
  afterwards,
  agentKey,
  agentNow,
  change,
  day,
  HOUR,
  MINUTE,
  moment,
} from './fixtures.ts';

const DAYS = 14;
const WAITING_AGENTS = 3;

/** `nowMs` is a time of the last day, after eight in the morning. */
export function crowdInput(
  nowMs: number,
  agentCount = 45,
): Pick<ActivityInput, 'days' | 'agents' | 'factories'> {
  const today = new Date(nowMs).setHours(0, 0, 0, 0);
  const keys = Array.from({ length: agentCount }, (_, i) =>
    agentKey(`t${i + 1}`, today - 20 * 24 * HOUR + i),
  );
  const days = Array.from({ length: DAYS }, (_, i): HistoryDayRecord => {
    const midnight = today - (DAYS - 1 - i) * 24 * HOUR;
    const startMs = midnight + 8 * HOUR;
    const endMs = Math.min(nowMs, midnight + 22 * HOUR);
    const changes = keys
      .flatMap((agent, index) => {
        const own: HistoryAgentChange[] = [];
        let state: HistoryAgentState | null = null;
        let turn = 0;
        let atMs = startMs + (index % 12) * MINUTE;
        while (atMs < endMs) {
          const isEnd: boolean = state === 'working';
          const to: HistoryAgentState = isEnd ? (turn % 5 === 4 ? 'blocked' : 'done') : 'working';
          if (isEnd) turn += 1;
          own.push(change(atMs, agent, state, to, turn));
          state = to;
          atMs += (9 + ((index * 7 + turn * 5) % 7)) * MINUTE;
        }
        return own;
      })
      .sort((a, b) => a.atMs - b.atMs);
    const night = keys.slice(0, 20).map((agent) =>
      afterwards(
        agent,
        [1, 2, 3, 4, 5].map((hour) => midnight + hour * HOUR),
      ),
    );
    return day([{ startMs, endMs }], changes, night);
  });
  const moments = Array.from({ length: 40 }, (_, i) =>
    moment(
      i % 3 === 0 ? 'closed-issue' : 'merged-pull-request',
      nowMs - (i + 1) * 5 * HOUR,
      90 - i,
    ),
  );
  return {
    days,
    agents: keys.map((key, i) => {
      const isWaiting = i < WAITING_AGENTS;
      return agentNow(key, `agent ${i + 1}`, {
        status: isWaiting ? 'blocked' : i % 2 === 0 ? 'idle' : 'working',
        sinceMs: nowMs - 5 * MINUTE,
        blockedKind: isWaiting ? 'question' : null,
        blockedRequest: isWaiting ? 'Which one?' : null,
      });
    }),
    factories: [
      { id: 'demo', name: 'Demo works', repositoryActivity: activity(nowMs, moments) },
      { id: 'unread', name: 'Quiet works', repositoryActivity: null },
    ],
  };
}
