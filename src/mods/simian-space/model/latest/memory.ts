/**
 * What agents said of themselves at a change. The history keeps no names and no texts, so this is
 * held in memory and is gone after a restart. To be called with the same snapshot and the same
 * time as the recorder of the history. Imports ONLY from `model/`.
 */

import { formatHistoryAgentKey, parseHistoryAgentAddress } from '../history/types.ts';
import type { LatestAgentNow, LatestMemory, LatestNote } from './types.ts';

const MAX_NOTES_PER_AGENT = 300;

export function latestAgentKey(agent: Pick<LatestAgentNow, 'address' | 'createdMs'>) {
  return parseHistoryAgentAddress(agent.address, agent.createdMs ?? null);
}

/** The memory after one look at the agents, without what was last seen before `keepFromMs`. */
export function rememberAgents(
  memory: LatestMemory,
  agents: readonly LatestAgentNow[],
  nowMs: number,
  keepFromMs: number,
): LatestMemory {
  const next = new Map<string, readonly LatestNote[]>();
  for (const [key, notes] of memory) {
    const last = notes.at(-1);
    if (last === undefined || last.lastSeenMs < keepFromMs) continue;
    const first = notes[0];
    next.set(
      key,
      first !== undefined && first.lastSeenMs < keepFromMs
        ? notes.filter((note) => note.lastSeenMs >= keepFromMs)
        : notes,
    );
  }
  for (const agent of agents) {
    const parsed = latestAgentKey(agent);
    if (parsed === null) continue;
    const key = formatHistoryAgentKey(parsed);
    const notes = next.get(key) ?? [];
    const last = notes.at(-1);
    const seen = noteOf(agent, nowMs);
    if (last !== undefined && last.state === seen.state && last.sinceMs === seen.sinceMs) {
      next.set(key, [...notes.slice(0, -1), joined(last, seen)]);
    } else {
      next.set(key, [...notes.slice(1 - MAX_NOTES_PER_AGENT), seen]);
    }
  }
  return next;
}

function noteOf(agent: LatestAgentNow, nowMs: number): LatestNote {
  return {
    state: agent.status,
    sinceMs: agent.sinceMs,
    firstSeenMs: nowMs,
    lastSeenMs: nowMs,
    name: agent.label,
    system: { id: agent.systemId, name: agent.systemName },
    task: agent.currentTask,
    question: agent.status === 'blocked' ? agent.blockedRequest : null,
  };
}

// The first words stay; what came a moment later than the state is added.
function joined(first: LatestNote, seen: LatestNote): LatestNote {
  return {
    ...first,
    lastSeenMs: seen.lastSeenMs,
    task: first.task ?? seen.task,
    question: first.question ?? seen.question,
  };
}
