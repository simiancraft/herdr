/**
 * Strict numeric/address stdout parser and per-day history/talk projection
 * for 24-hour retroactive session-record reads.
 */

import { isNonNegativeSafeInt, isPositiveSafeInt } from '../../model/guards.ts';
import { createEmptyDayRecord } from '../../model/history/record.ts';
import { formatLocalDateKey } from '../../model/history/time.ts';
import {
  type HistoryAfterwardsRecord,
  type HistoryAfterwardsSoftware,
  type HistoryAfterwardsTurn,
  type HistoryDayRecord,
  type HistoryTalk,
  isValidTalkAddress,
  parseHistoryAgentAddress,
  resolveTalkSenderAddress,
} from '../../model/history/types.ts';
import { isValidEpochMs } from '../../model/time.ts';
import type { TalkReceiverCoverage } from '../../model/types.ts';

const STRICT_AWAY_LEGACY_LINE_RE =
  /^\d+ (?:1|2) \d+ \d+ \d+ (?:-|\d+:(?:-|\d+)(?:,\d+:(?:-|\d+))*) (?:-|\d+(?:,\d+)*)$/;
const STRICT_AWAY_LINE_RE =
  /^\d+ (?:1|2) \d+ \d+ \d+ \d+ (?:0|1) (?:-|\d+:(?:-|\d+)(?:,\d+:(?:-|\d+))*) (?:-|\d+(?:,\d+)*) (?:-|\d+:(?:\?|(?:[A-Za-z0-9._-]{1,64}\/)?t[0-9a-z]{1,8})(?:,\d+:(?:\?|(?:[A-Za-z0-9._-]{1,64}\/)?t[0-9a-z]{1,8}))*)$/;

export interface AwayLivePidBinding {
  readonly address: string;
  readonly createdMs: number | null;
}

interface ParsedAwayRawTalk {
  readonly atMs: number;
  readonly rawSender: string | null;
}

export interface ParsedAwayScriptRecord {
  readonly opaqueOrdinal: number;
  readonly software: HistoryAfterwardsSoftware;
  readonly matchedPid: number | null;
  readonly recordAtMs: number;
  readonly readFromMs: number;
  readonly lastAtMs: number;
  readonly truncated: boolean;
  readonly turns: readonly HistoryAfterwardsTurn[];
  readonly questions: readonly number[];
  readonly talks: readonly ParsedAwayRawTalk[];
}

/**
 * Strictly validates and parses numeric-only `stdout` lines emitted by `AGENT_AWAY_SH_SCRIPT`.
 * Rejects any line containing unexpected tokens or out-of-range timestamps.
 */
export function parseAgentAwayStdout(stdout: string): readonly ParsedAwayScriptRecord[] {
  const out: ParsedAwayScriptRecord[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const isNew = STRICT_AWAY_LINE_RE.test(line);
    const isLegacy = !isNew && STRICT_AWAY_LEGACY_LINE_RE.test(line);
    if (!(isNew || isLegacy)) continue;

    const parts = line.split(' ');
    let ordRaw: string | undefined;
    let swRaw: string | undefined;
    let pidRaw: string | undefined;
    let startRaw: string | undefined;
    let readFromRaw: string | undefined;
    let lastRaw: string | undefined;
    let cutFlagRaw: string | undefined;
    let turnsRaw: string | undefined;
    let questRaw: string | undefined;
    let talksRaw: string | undefined;

    if (isNew && parts.length === 10) {
      [
        ordRaw,
        swRaw,
        pidRaw,
        startRaw,
        readFromRaw,
        lastRaw,
        cutFlagRaw,
        turnsRaw,
        questRaw,
        talksRaw,
      ] = parts;
    } else if (isLegacy && parts.length === 7) {
      [ordRaw, swRaw, pidRaw, startRaw, lastRaw, turnsRaw, questRaw] = parts;
      readFromRaw = startRaw;
      cutFlagRaw = '0';
      talksRaw = '-';
    } else {
      continue;
    }

    if (
      !(
        ordRaw &&
        swRaw &&
        pidRaw &&
        startRaw &&
        readFromRaw &&
        lastRaw &&
        cutFlagRaw &&
        turnsRaw &&
        questRaw &&
        talksRaw
      )
    ) {
      continue;
    }

    const opaqueOrdinal = Number(ordRaw);
    const matchedPidNum = Number(pidRaw);
    const recordAtMs = Number(startRaw);
    const readFromMs = Number(readFromRaw);
    const lastAtMs = Number(lastRaw);
    if (
      !(
        isPositiveSafeInt(opaqueOrdinal) &&
        isNonNegativeSafeInt(matchedPidNum) &&
        isValidEpochMs(recordAtMs) &&
        isValidEpochMs(readFromMs) &&
        isValidEpochMs(lastAtMs)
      )
    ) {
      continue;
    }

    const software: HistoryAfterwardsSoftware | null =
      swRaw === '1' ? 'claude-code' : swRaw === '2' ? 'codex' : null;
    if (software === null) continue;

    const turns: HistoryAfterwardsTurn[] = [];
    if (turnsRaw !== '-') {
      for (const item of turnsRaw.split(',')) {
        const [atStr, durStr] = item.split(':');
        if (!(atStr && durStr)) continue;
        const atMs = Number(atStr);
        if (!isValidEpochMs(atMs)) continue;
        const durationMs = durStr === '-' ? null : Number(durStr);
        if (durationMs !== null && !isNonNegativeSafeInt(durationMs)) continue;
        turns.push({ atMs, durationMs });
      }
    }

    const questions: number[] = [];
    if (questRaw !== '-') {
      for (const qStr of questRaw.split(',')) {
        const qAt = Number(qStr);
        if (isValidEpochMs(qAt)) {
          questions.push(qAt);
        }
      }
    }

    const talks: ParsedAwayRawTalk[] = [];
    if (talksRaw !== '-') {
      for (const pair of talksRaw.split(',')) {
        const colonIdx = pair.indexOf(':');
        if (colonIdx <= 0) continue;
        const tsStr = pair.slice(0, colonIdx);
        const senderStr = pair.slice(colonIdx + 1);
        const atMs = Number(tsStr);
        if (!isValidEpochMs(atMs)) continue;
        const rawSender = isValidTalkAddress(senderStr) ? senderStr : null;
        talks.push({ atMs, rawSender });
      }
    }

    if (turns.length === 0 && questions.length === 0 && talks.length === 0 && matchedPidNum <= 0) {
      continue;
    }

    const clampedLast = Math.max(recordAtMs, lastAtMs);
    const clampedReadFrom = Math.min(clampedLast, Math.max(recordAtMs, readFromMs));

    out.push({
      opaqueOrdinal,
      software,
      matchedPid: matchedPidNum > 0 ? matchedPidNum : null,
      recordAtMs,
      readFromMs: clampedReadFrom,
      lastAtMs: clampedLast,
      truncated: cutFlagRaw === '1',
      turns,
      questions,
      talks,
    });
  }
  return out;
}

/**
 * Splits parsed 24-hour script records for one machine across local calendar days,
 * attaching live Herdr terminal addresses where matched, recovering inter-agent talks
 * for live terminals, and marking non-running records as `'ended'` without inventing names.
 */
export function buildAwayHistoryDayDeltas(
  machineKey: string | null,
  parsedRecords: readonly ParsedAwayScriptRecord[],
  liveByPid: ReadonlyMap<number, AwayLivePidBinding>,
): readonly HistoryDayRecord[] {
  return buildAwayMachineProjection(machineKey, parsedRecords, liveByPid).deltas;
}

/** Projects parsed away-pass records into per-day deltas, live talks, and receiver coverage. */
export function buildAwayMachineProjection(
  machineKey: string | null,
  parsedRecords: readonly ParsedAwayScriptRecord[],
  liveByPid: ReadonlyMap<number, AwayLivePidBinding>,
): {
  readonly deltas: readonly HistoryDayRecord[];
  readonly talks: readonly HistoryTalk[];
  readonly coverageByAddress: ReadonlyMap<string, TalkReceiverCoverage>;
} {
  const afterwardsByDate = new Map<string, HistoryAfterwardsRecord[]>();
  const talksByDate = new Map<string, HistoryTalk[]>();
  const allTalks: HistoryTalk[] = [];
  const coverageByAddress = new Map<string, TalkReceiverCoverage>();

  for (const rec of parsedRecords) {
    const binding = rec.matchedPid !== null ? liveByPid.get(rec.matchedPid) : undefined;
    const parsedAddr =
      binding !== undefined ? parseHistoryAgentAddress(binding.address, binding.createdMs) : null;
    const machine = parsedAddr !== null ? parsedAddr.machine : machineKey;
    const terminal = parsedAddr !== null ? parsedAddr.terminal : null;
    const startMs = parsedAddr !== null ? parsedAddr.startMs : null;
    const state = terminal !== null ? 'live' : 'ended';

    if (binding !== undefined && isValidTalkAddress(binding.address)) {
      coverageByAddress.set(binding.address, {
        readFromMs: rec.readFromMs,
        reachedBof: !rec.truncated,
      });
      for (const rawTalk of rec.talks) {
        const from = resolveTalkSenderAddress(rawTalk.rawSender, binding.address);
        const talk: HistoryTalk = { atMs: rawTalk.atMs, from, to: binding.address };
        allTalks.push(talk);
        const dateKey = formatLocalDateKey(talk.atMs);
        const tList = talksByDate.get(dateKey);
        if (tList !== undefined) tList.push(talk);
        else talksByDate.set(dateKey, [talk]);
      }
    }

    const turnsByDate = new Map<string, HistoryAfterwardsTurn[]>();
    for (const turn of rec.turns) {
      const dateKey = formatLocalDateKey(turn.atMs);
      const list = turnsByDate.get(dateKey);
      if (list !== undefined) list.push(turn);
      else turnsByDate.set(dateKey, [turn]);
    }

    const questionsByDate = new Map<string, number[]>();
    for (const qAt of rec.questions) {
      const dateKey = formatLocalDateKey(qAt);
      const list = questionsByDate.get(dateKey);
      if (list !== undefined) list.push(qAt);
      else questionsByDate.set(dateKey, [qAt]);
    }

    const dates = new Set<string>([...turnsByDate.keys(), ...questionsByDate.keys()]);
    for (const dateKey of dates) {
      const dayTurns = turnsByDate.get(dateKey) ?? [];
      const dayQuestions = questionsByDate.get(dateKey) ?? [];
      if (dayTurns.length === 0 && dayQuestions.length === 0) continue;
      const entry: HistoryAfterwardsRecord = {
        machine,
        software: rec.software,
        state,
        terminal,
        startMs,
        recordAtMs: rec.recordAtMs,
        ...(rec.readFromMs > rec.recordAtMs ? { readFromMs: rec.readFromMs } : {}),
        lastAtMs: rec.lastAtMs,
        turns: dayTurns,
        questions: dayQuestions,
      };
      const list = afterwardsByDate.get(dateKey);
      if (list !== undefined) list.push(entry);
      else afterwardsByDate.set(dateKey, [entry]);
    }
  }

  const allDates = [...new Set<string>([...afterwardsByDate.keys(), ...talksByDate.keys()])].sort(
    (a, b) => (a < b ? -1 : a > b ? 1 : 0),
  );

  const deltas: HistoryDayRecord[] = [];
  for (const date of allDates) {
    const readAfterwards = afterwardsByDate.get(date);
    const talks = talksByDate.get(date);
    deltas.push({
      ...createEmptyDayRecord(date),
      ...(readAfterwards !== undefined && readAfterwards.length > 0 ? { readAfterwards } : {}),
      ...(talks !== undefined && talks.length > 0 ? { talks } : {}),
    });
  }

  return { deltas, talks: allTalks, coverageByAddress };
}
