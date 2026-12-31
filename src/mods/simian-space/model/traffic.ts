import { type HistoryTalk, isValidTalkAddress } from './history/types.ts';
import type {
  AgentReceivedTalkSummary,
  AgentTalkSenderCount,
  Body,
  ExchangeItem,
  TalkPairSummary,
  TalkReceiverCoverage,
  TalkWindowSummary,
} from './types.ts';

export const TALK_LINE_WINDOW_MS = 60 * 60_000;
const TALK_COUNT_WINDOW_MS = 24 * 60 * 60_000;
const FUTURE_SKEW_TOLERANCE_MS = 60_000;
const MAX_INLINE_TALK_SENDERS = 5;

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
 * Aggregates 24-hour inter-agent conversation counts by pair and by receiver with last timestamp,
 * keeping ended addresses visible as their literal address without invented names, counting
 * unrecognized senders separately, and marking receivers whose 24-hour window was only partially read.
 */
export function summarizeTalkWindow(
  talks: readonly HistoryTalk[],
  bodies: readonly Body[],
  nowMs: number,
  windowMs = TALK_COUNT_WINDOW_MS,
  coverageByReceiver?: ReadonlyMap<string, TalkReceiverCoverage>,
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

  interface SenderAcc {
    readonly fromAddress: string | null;
    count: number;
    lastAtMs: number;
  }

  const pairByKey = new Map<string, PairAcc>();
  const receiverSenders = new Map<string, Map<string, SenderAcc>>();

  for (const talk of talks) {
    if (!(talk.atMs >= minAt && talk.atMs <= maxAt && isValidTalkAddress(talk.to))) {
      continue;
    }
    const validFrom = talk.from !== null && isValidTalkAddress(talk.from) ? talk.from : null;
    if (validFrom !== null && validFrom === talk.to) {
      continue;
    }

    let senderMap = receiverSenders.get(talk.to);
    if (senderMap === undefined) {
      senderMap = new Map<string, SenderAcc>();
      receiverSenders.set(talk.to, senderMap);
    }
    const senderKey = validFrom ?? '?';
    let sAcc = senderMap.get(senderKey);
    if (sAcc === undefined) {
      sAcc = { fromAddress: validFrom, count: 0, lastAtMs: talk.atMs };
      senderMap.set(senderKey, sAcc);
    }
    sAcc.count += 1;
    if (talk.atMs > sAcc.lastAtMs) {
      sAcc.lastAtMs = talk.atMs;
    }

    if (validFrom === null) {
      unknownSenderCount += 1;
      continue;
    }

    knownMessages += 1;
    const forward = validFrom < talk.to;
    const addrA = forward ? validFrom : talk.to;
    const addrB = forward ? talk.to : validFrom;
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
        lastFromAddress: validFrom,
        lastToAddress: talk.to,
      };
      pairByKey.set(key, acc);
    }
    acc.count += 1;
    if (forward) acc.aToBCount += 1;
    else acc.bToACount += 1;
    if (talk.atMs >= acc.lastAtMs) {
      acc.lastAtMs = talk.atMs;
      acc.lastFromAddress = validFrom;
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

  const byReceiver = new Map<string, AgentReceivedTalkSummary>();
  for (const [receiverAddress, senderMap] of receiverSenders.entries()) {
    const senders: AgentTalkSenderCount[] = [...senderMap.values()].sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.lastAtMs !== a.lastAtMs) return b.lastAtMs - a.lastAtMs;
      const fa = a.fromAddress ?? '~';
      const fb = b.fromAddress ?? '~';
      return fa < fb ? -1 : fa > fb ? 1 : 0;
    });
    let totalForReceiver = 0;
    for (const s of senders) totalForReceiver += s.count;
    const cov = coverageByReceiver?.get(receiverAddress);
    const incompleteSinceMs =
      cov !== undefined && !cov.reachedBof && cov.readFromMs > minAt ? cov.readFromMs : null;
    byReceiver.set(receiverAddress, {
      receiverAddress,
      senders,
      totalMessages: totalForReceiver,
      incompleteSinceMs,
    });
  }

  return {
    pairs,
    byReceiver,
    totalMessages: knownMessages + unknownSenderCount,
    unknownSenderCount,
  };
}

/**
 * Formats an agent's 24-hour received-messages readout for the inspector:
 * `"Messages, 24 h: 12 from t6, 4 from t20"`, appending `" · since 14:10"` when incomplete.
 */
export function formatAgentReceivedTalks24h(
  summary: AgentReceivedTalkSummary,
  formatSinceClock: (atMs: number) => string,
): { readonly text: string; readonly fullTooltip: string } {
  const formatEntry = (s: AgentTalkSenderCount) =>
    `${s.count} from ${s.fromAddress ?? 'sender unknown'}`;
  const allParts = summary.senders.map(formatEntry);
  const inlineParts =
    summary.senders.length > MAX_INLINE_TALK_SENDERS
      ? [
          ...allParts.slice(0, MAX_INLINE_TALK_SENDERS),
          `+${summary.senders.length - MAX_INLINE_TALK_SENDERS} more`,
        ]
      : allParts;
  const sinceSuffix =
    summary.incompleteSinceMs !== null
      ? ` · since ${formatSinceClock(summary.incompleteSinceMs)}`
      : '';
  return {
    text: `Messages, 24 h: ${inlineParts.join(', ')}${sinceSuffix}`,
    fullTooltip: `Messages, 24 h: ${allParts.join(', ')}${sinceSuffix}`,
  };
}
