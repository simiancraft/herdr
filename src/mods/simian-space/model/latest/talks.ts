/**
 * Messages between agents as rows of Latest: one row for all messages between the same two, each
 * within ten minutes of the next, whoever wrote them. Imports ONLY from `model/`.
 */

import { type HistoryTalk, isValidTalkAddress } from '../history/types.ts';
import type { LatestAgent, TalkRow } from './types.ts';

const NEXT_WITHIN_MS = 10 * 60_000;

/** Rows of `talks`, in no order, and how many messages have no known sender. */
export function rowsOfTalks(
  talks: readonly HistoryTalk[],
  agentAt: (address: string, atMs: number) => LatestAgent,
  lastVisitMs: number | null,
): { readonly rows: readonly TalkRow[]; readonly withoutSender: number } {
  const rows: TalkRow[] = [];
  const openRows = new Map<string, number>();
  const seen = new Set<string>();
  let withoutSender = 0;
  for (const talk of [...talks].sort((a, b) => a.atMs - b.atMs)) {
    const id = `wrote|${talk.atMs}|${talk.from ?? ''}|${talk.to}`;
    if (talk.from === talk.to || !isValidTalkAddress(talk.to) || seen.has(id)) continue;
    seen.add(id);
    if (talk.from === null || !isValidTalkAddress(talk.from)) {
      withoutSender += 1;
      continue;
    }
    const from = agentAt(talk.from, talk.atMs);
    const to = agentAt(talk.to, talk.atMs);
    const isNew = lastVisitMs !== null && talk.atMs > lastVisitMs;
    const pair = JSON.stringify([isNew, ...[from.key, to.key].sort()]);
    const at = openRows.get(pair) ?? -1;
    const row = rows[at];
    if (row !== undefined && talk.atMs - row.atMs <= NEXT_WITHIN_MS) {
      const isForward = row.from.key === from.key;
      rows[at] = {
        ...row,
        forward: row.forward + (isForward ? 1 : 0),
        back: row.back + (isForward ? 0 : 1),
        atMs: talk.atMs,
      };
      continue;
    }
    openRows.set(pair, rows.length);
    rows.push({
      id,
      kind: 'wrote',
      from,
      to,
      forward: 1,
      back: 0,
      fromMs: talk.atMs,
      atMs: talk.atMs,
      isNew,
      isOpen: false,
    });
  }
  return { rows, withoutSender };
}
