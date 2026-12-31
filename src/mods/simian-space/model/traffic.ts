import { type HistoryTalk, isValidTalkAddress } from './history/types.ts';
import type { Body, ExchangeItem, TalkPairSummary, TalkWindowSummary } from './types.ts';

export const TALK_LINE_WINDOW_MS = 60 * 60_000;
const TALK_COUNT_WINDOW_MS = 24 * 60 * 60_000;
const FUTURE_SKEW_TOLERANCE_MS = 60_000;

export function recentRoutes(
  messages: readonly ExchangeItem[],
  now: number,
  windowMs = TALK_LINE_WINDOW_MS,
) {
  const routes = new Map<string, { weight: number; items: ExchangeItem[] }>();
  for (const message of messages) {
    const age = now - message.atMs;
    if (!(age >= 0 && age < windowMs) || message.fromId === message.toId) continue;
    const key = JSON.stringify([message.fromId, message.toId].sort());
    const route = routes.get(key) ?? { weight: 0, items: [] };
    route.items.push(message);
    route.weight += 1 - age / windowMs;
    routes.set(key, route);
  }
  return Array.from(routes.values(), (route) => ({
    strength: Math.min(1, route.weight / 4),
    items: route.items.sort((a, b) => b.atMs - a.atMs),
  })).sort((a, b) => b.strength - a.strength);
}

/**
 * Aggregates 24-hour inter-agent conversation counts by pair with last timestamp,
 * keeping ended addresses visible as their literal address without invented names
 * and counting unrecognized senders separately under `unknownSenderCount`.
 */
export function summarizeTalkWindow(
  talks: readonly HistoryTalk[],
  bodies: readonly Body[],
  nowMs: number,
  windowMs = TALK_COUNT_WINDOW_MS,
): TalkWindowSummary {
  const bodyByAddress = new Map<string, Body>();
  for (const body of bodies) {
    bodyByAddress.set(body.address, body);
  }

  const minAt = nowMs - windowMs;
  const maxAt = nowMs + FUTURE_SKEW_TOLERANCE_MS;
  let unknownSenderCount = 0;
  let knownMessages = 0;

  interface PairAcc {
    readonly addrA: string;
    readonly addrB: string;
    count: number;
    aToBCount: number;
    bToACount: number;
    lastAtMs: number;
    lastFromAddress: string;
    lastToAddress: string;
  }

  const pairByKey = new Map<string, PairAcc>();

  for (const talk of talks) {
    if (!(talk.atMs >= minAt && talk.atMs <= maxAt && isValidTalkAddress(talk.to))) {
      continue;
    }
    if (talk.from === null || !isValidTalkAddress(talk.from)) {
      unknownSenderCount += 1;
      continue;
    }
    if (talk.from === talk.to) {
      continue;
    }

    knownMessages += 1;
    const forward = talk.from < talk.to;
    const addrA = forward ? talk.from : talk.to;
    const addrB = forward ? talk.to : talk.from;
    const key = `${addrA}\u0000${addrB}`;
    let acc = pairByKey.get(key);
    if (acc === undefined) {
      acc = {
        addrA,
        addrB,
        count: 0,
        aToBCount: 0,
        bToACount: 0,
        lastAtMs: talk.atMs,
        lastFromAddress: talk.from,
        lastToAddress: talk.to,
      };
      pairByKey.set(key, acc);
    }
    acc.count += 1;
    if (forward) acc.aToBCount += 1;
    else acc.bToACount += 1;
    if (talk.atMs >= acc.lastAtMs) {
      acc.lastAtMs = talk.atMs;
      acc.lastFromAddress = talk.from;
      acc.lastToAddress = talk.to;
    }
  }

  const pairs: TalkPairSummary[] = [...pairByKey.values()]
    .map((acc) => {
      const bodyA = bodyByAddress.get(acc.addrA);
      const bodyB = bodyByAddress.get(acc.addrB);
      return {
        agentAAddress: acc.addrA,
        agentABodyId: bodyA?.id ?? null,
        agentALabel: bodyA?.label ?? acc.addrA,
        agentBAddress: acc.addrB,
        agentBBodyId: bodyB?.id ?? null,
        agentBLabel: bodyB?.label ?? acc.addrB,
        count: acc.count,
        aToBCount: acc.aToBCount,
        bToACount: acc.bToACount,
        lastAtMs: acc.lastAtMs,
        lastFromAddress: acc.lastFromAddress,
        lastToAddress: acc.lastToAddress,
      };
    })
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.lastAtMs !== a.lastAtMs) return b.lastAtMs - a.lastAtMs;
      if (a.agentAAddress !== b.agentAAddress) {
        return a.agentAAddress < b.agentAAddress ? -1 : 1;
      }
      return a.agentBAddress < b.agentBAddress ? -1 : a.agentBAddress > b.agentBAddress ? 1 : 0;
    });

  return {
    pairs,
    totalMessages: knownMessages + unknownSenderCount,
    unknownSenderCount,
  };
}
