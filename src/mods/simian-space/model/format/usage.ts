/**
 * Pure wording and coverage breakdown for opt-in live token and context reading (`Settings > Data`).
 * Imports ONLY from `model/` (zero `io/`, `ui/`, `herdr`, or `gpui-kit` imports).
 */

import { remembered } from '../remembered.ts';
import { isHostUnavailable } from '../select/availability.ts';
import type { SnapshotIndex } from '../select/snapshot-index.ts';
import type { Body, SimianSpaceSnapshot, TokenRates } from '../types.ts';
import { formatTokens, hasReportedContext, hasTokenRate } from './agent.ts';
import { formatCountNoun } from './grammar.ts';

const UNSEEN: Rate = { perMin: null, isLowerBound: true };

export const AGENT_USAGE_SWITCH_ID = 'settings-agent-usage-switch';
export const AGENT_USAGE_SWITCH_LABEL = 'Read session records';
export const AGENT_USAGE_OFF_TOOLTIP = `Turn on “${AGENT_USAGE_SWITCH_LABEL}” in Settings > Data for messages, token rates, and context.`;
/** The same in short lines, for a tooltip that has to fit a narrow window. */
export const AGENT_USAGE_OFF_LINES = `Turn on “${AGENT_USAGE_SWITCH_LABEL}”\nin Settings > Data.`;
/** What is off, and where to turn it on: one line with a dot between, or one below the other. */
export const AGENTS_USAGE_OFF_BANNER = [
  `${AGENT_USAGE_SWITCH_LABEL} · Off`,
  'Settings › Data',
] as const;
export const AGENT_USAGE_SAVE_ERROR_MESSAGE =
  'Could not save this choice. It applies until this window closes.';
export const AGENT_USAGE_RETRY_SAVE_ID = 'settings-agent-usage-retry-save';

export interface AgentUsageStatusInput {
  readonly enabled: boolean;
  readonly hasPolledWhenEnabled: boolean;
  readonly polling: boolean;
  readonly saveFailed?: boolean;
  readonly windowsMachineIds: ReadonlySet<string>;
}

interface AgentUsageReasonRow {
  readonly key: string;
  readonly tone: 'reporting' | 'unreported';
  readonly count: number;
  readonly label: string;
}

interface AgentUsageCoverageSummary {
  readonly reportingCount: number;
  readonly notReportingCount: number;
  readonly totalCount: number;
  readonly headline: string;
  readonly subline: string | null;
  readonly rows: readonly AgentUsageReasonRow[];
}

/**
 * Classifies how many live agents report token/context numbers and groups non-reporting
 * agents by exact reason (unavailable host, Windows without `sh`, Codex shared background
 * service with no own rollout file in the terminal process, Claude without a matched turn,
 * or unsupported software).
 */
export function summarizeAgentUsageCoverage(
  snapshot: Pick<SimianSpaceSnapshot, 'mode' | 'bodies'>,
  index: Pick<SnapshotIndex, 'machineById'>,
  status: AgentUsageStatusInput,
): AgentUsageCoverageSummary {
  const bodies = snapshot.bodies;
  const totalCount = bodies.length;

  if (snapshot.mode === 'demo') {
    const demoReporting = bodies.filter((b) => bodyReportsUsage(b)).length;
    return {
      reportingCount: demoReporting,
      notReportingCount: totalCount - demoReporting,
      totalCount,
      headline: `Demo mode shows fictional numbers (${demoReporting} of ${formatCountNoun(totalCount, 'agent', 'agents')})`,
      subline: status.enabled
        ? 'Live reading is on and runs whenever you switch back to Live.'
        : 'Live reading is off. Your choice here applies when you switch to Live.',
      rows: [],
    };
  }

  if (!status.enabled) {
    return {
      reportingCount: 0,
      notReportingCount: totalCount,
      totalCount,
      headline:
        totalCount === 0
          ? 'Off · no live agents running'
          : `Off · 0 of ${formatCountNoun(totalCount, 'agent', 'agents')} reporting`,
      subline: 'Turn on the switch above to read token counts and context usage in Live.',
      rows:
        totalCount > 0
          ? [
              {
                key: 'off',
                tone: 'unreported',
                count: totalCount,
                label: `${formatCountNoun(totalCount, 'agent', 'agents')} not reporting because reading is turned off`,
              },
            ]
          : [],
    };
  }

  if (!status.hasPolledWhenEnabled && totalCount > 0) {
    return {
      reportingCount: 0,
      notReportingCount: totalCount,
      totalCount,
      headline: `Checking ${formatCountNoun(totalCount, 'live agent', 'live agents')}...`,
      subline: 'Reading the tail of matched session records.',
      rows: [],
    };
  }

  if (totalCount === 0) {
    return {
      reportingCount: 0,
      notReportingCount: 0,
      totalCount: 0,
      headline: 'On · no live agents running',
      subline: 'Numbers appear automatically once a Claude Code or Codex terminal starts.',
      rows: [],
    };
  }

  let reportingCount = 0;
  let unavailableCount = 0;
  let windowsCount = 0;
  let codexUnmatchedCount = 0;
  let claudeUnmatchedCount = 0;
  let unsupportedSoftwareCount = 0;

  for (const body of bodies) {
    if (bodyReportsUsage(body)) {
      reportingCount += 1;
      continue;
    }
    if (isHostUnavailable(body, index)) {
      unavailableCount += 1;
      continue;
    }
    if (status.windowsMachineIds.has(body.machineId)) {
      windowsCount += 1;
      continue;
    }
    const kind = classifyAgentRecordFamily(body);
    if (kind === 'codex') {
      codexUnmatchedCount += 1;
    } else if (kind === 'claude') {
      claudeUnmatchedCount += 1;
    } else {
      unsupportedSoftwareCount += 1;
    }
  }

  const notReportingCount = totalCount - reportingCount;
  const rows: AgentUsageReasonRow[] = [];
  if (reportingCount > 0) {
    rows.push({
      key: 'reporting',
      tone: 'reporting',
      count: reportingCount,
      label: `${formatCountNoun(reportingCount, 'agent', 'agents')} reporting token and context numbers`,
    });
  }

  const unrepBuckets: Array<{
    readonly key: string;
    readonly count: number;
    readonly reason: string;
  }> = [
    {
      key: 'codex-daemon',
      count: codexUnmatchedCount,
      reason:
        'Codex without an open own rollout record in its process (shared background service or no completed turn)',
    },
    {
      key: 'claude-unmatched',
      count: claudeUnmatchedCount,
      reason: 'Claude Code without a matched session record or completed turn yet',
    },
    {
      key: 'unsupported',
      count: unsupportedSoftwareCount,
      reason: 'other agent software (only Claude Code and Codex session records are read today)',
    },
    {
      key: 'windows',
      count: windowsCount,
      reason: 'on a Windows machine (no sh filter available)',
    },
    {
      key: 'unavailable',
      count: unavailableCount,
      reason: 'on an unavailable machine',
    },
  ];

  unrepBuckets
    .filter((b) => b.count > 0)
    .sort((a, b) => b.count - a.count)
    .forEach((b) => {
      rows.push({
        key: b.key,
        tone: 'unreported',
        count: b.count,
        label: `${formatCountNoun(b.count, 'agent', 'agents')}: ${b.reason}`,
      });
    });

  return {
    reportingCount,
    notReportingCount,
    totalCount,
    headline: `${reportingCount} reporting · ${notReportingCount} not reporting (${formatCountNoun(totalCount, 'live agent', 'live agents')})`,
    subline: null,
    rows,
  };
}

export function contextShare(body: Body) {
  const { contextUsed: used, contextCapacity: capacity } = body;
  return used !== null && used >= 0 && capacity !== null && capacity > 0 ? used / capacity : null;
}

export function totalRate(body: Body) {
  const r = body.rates;
  if (!(r && hasTokenRate(body))) return null;
  return (r.readPerMin ?? 0) + (r.writtenPerMin ?? 0);
}

/** `totalRate` in words, with "≥" where a part of it was not seen. */
export function rateBound(body: Body): string {
  const rates = body.rates;
  const isLowerBound =
    !rates?.rateCovered || rates.readPerMin === null || rates.writtenPerMin === null;
  return boundText({ perMin: totalRate(body), isLowerBound }, wholeRateText);
}

/** `line` holds the rates in at most `chars` characters where a short form fits. */
export function usageText(body: Body, chars = Number.POSITIVE_INFINITY) {
  const texts = usageTexts(body);
  const text = texts.get(chars) ?? writeUsageText(body, chars);
  texts.set(chars, text);
  return text;
}

/** What one agent, or several together, read and write per minute. */
export interface UsageRates {
  readonly read: Rate;
  readonly written: Rate;
}

interface Rate {
  /** `null` when nobody said anything about it. */
  readonly perMin: number | null;
  /** Something is missing: an agent that did not report, or a part of the five minutes. */
  readonly isLowerBound: boolean;
}

/**
 * The words for token rates, the same for one agent and for several: what was seen, with "≥"
 * where something is missing, zero included. In the longest form that `chars` characters hold;
 * the short ones leave out the unit and the decimals, and the tooltip has both.
 */
export function rateWords(
  { read: reads, written: writes }: UsageRates,
  chars = Number.POSITIVE_INFINITY,
): string {
  if (reads.perMin === null && writes.perMin === null) return 'Tokens not reported';
  const say = (read: string, written: string, write: (rate: number) => string): string =>
    `${read} ${boundText(reads, write)} · ${written} ${boundText(writes, write)}`;
  const exact = `${say('Read', 'Written', rateText)} / min`;
  if (exact.length <= chars) return exact;
  const whole = say('Read', 'Written', wholeRateText);
  if (whole.length + ' / min'.length <= chars) return `${whole} / min`;
  return whole.length <= chars ? whole : say('In', 'Out', wholeRateText);
}

/** `rateWords` of one agent. */
export function rateLine(body: Body, chars: number): string {
  return rateWords(ratesOf([body]), chars);
}

/** One drawing of Agents asks for the same list four times. */
export const usageSummary = remembered((bodies: readonly Body[]) => {
  const rates = ratesOf(bodies);
  let peak = 0,
    highest: Body | null = null,
    full = 0;
  let covered = true;
  let helperRead = 0,
    helperWritten = 0;
  for (const body of bodies) {
    if ((contextShare(body) ?? 0) >= 0.9) full++;
    const total = totalRate(body);
    const r = body.rates;
    if (total === null || !r) continue;
    helperRead += r.helpers?.readPerMin ?? 0;
    helperWritten += r.helpers?.writtenPerMin ?? 0;
    if (!r.rateCovered) covered = false;
    if (total > peak) {
      highest = body;
      peak = total;
    }
  }
  return {
    peak,
    highest,
    full,
    rates,
    boundReason: boundReason(bodies, rates),
    helpers: helperShareText({
      readPerMin: rates.read.perMin,
      writtenPerMin: rates.written.perMin,
      rateCovered: covered,
      ...(helperRead + helperWritten > 0
        ? { helpers: { readPerMin: helperRead, writtenPerMin: helperWritten } }
        : {}),
    }),
  };
});

/** By width: every row of Agents asks in every drawing, and only a few widths are in use. */
const usageTexts = remembered((_: Body) => new Map<number, ReturnType<typeof writeUsageText>>());

function writeUsageText(body: Body, chars: number) {
  const r = body.rates;
  const share = contextShare(body);
  const context =
    share === null
      ? body.contextUsed !== null && body.contextUsed >= 0
        ? `Context ${formatTokens(body.contextUsed)}`
        : 'Context not reported'
      : `Context ${Math.floor(share * 100 + 1e-9)}%${share >= 0.9 ? ' nearly full' : ''}`;
  const rates = ratesOf([body]);
  const summary = rateWords(rates);
  const line = summary.length <= chars ? summary : rateWords(rates, chars);
  if (!(r && hasTokenRate(body))) return { context, summary, line, tip: `${context}\n${summary}` };
  const fresh =
    r.readPerMin !== null && r.readCachedPerMin !== null
      ? Math.max(0, r.readPerMin - r.readCachedPerMin)
      : null;
  const part = (perMin: number | null) => boundText(seenRate(perMin, r.rateCovered), rateText);
  const split = `New ${part(fresh)} · From cache ${part(r.readCachedPerMin)}`;
  const helpers = helperShareText(r);
  return {
    context,
    summary,
    line,
    tip: `${context}\n${summary}\n${split}\n${helpers === null ? '' : `${helpers}\n`}Tokens per minute over the last five minutes`,
  };
}

/**
 * How much of the rates its helpers account for, or null when they had no part in them. Read and
 * Written each have a share of their own: repeated context makes reads far larger.
 */
function helperShareText(
  rates: Pick<TokenRates, 'readPerMin' | 'writtenPerMin' | 'rateCovered' | 'helpers'>,
): string | null {
  const { helpers } = rates;
  if (helpers === undefined) return null;
  // Both the part and the whole are lower bounds then, so their quotient says nothing.
  if (!rates.rateCovered) return 'Includes helpers · share not known';
  const parts: string[] = [];
  if (rates.readPerMin) parts.push(`${sharePercent(helpers.readPerMin, rates.readPerMin)} of read`);
  if (rates.writtenPerMin)
    parts.push(`${sharePercent(helpers.writtenPerMin, rates.writtenPerMin)} of written`);
  return parts.length ? `Of which helpers ${parts.join(' · ')}` : null;
}

function sharePercent(part: number, whole: number): string {
  const percent = (part / whole) * 100;
  if (percent > 0 && percent < 1) return '<1%';
  if (percent > 99 && percent < 100) return '>99%';
  return `${Math.round(percent)}%`;
}

function ratesOf(bodies: readonly Pick<Body, 'rates'>[]): UsageRates {
  const sum = (pick: (rates: TokenRates) => number | null): Rate => {
    let perMin: number | null = null;
    let isLowerBound = false;
    for (const { rates } of bodies) {
      const seen = rates ? seenRate(pick(rates), rates.rateCovered) : UNSEEN;
      if (seen.perMin !== null) perMin = (perMin ?? 0) + seen.perMin;
      if (seen.isLowerBound) isLowerBound = true;
    }
    return { perMin, isLowerBound };
  };
  return { read: sum((r) => r.readPerMin), written: sum((r) => r.writtenPerMin) };
}

/** Why a rate that is shown carries "≥", or null when none does. */
function boundReason(bodies: readonly Body[], { read, written }: UsageRates): string | null {
  if (![read, written].some((rate) => rate.perMin !== null && rate.isLowerBound)) return null;
  let silent = 0;
  let cut = 0;
  for (const { rates } of bodies) {
    if (!rates || (rates.readPerMin === null && rates.writtenPerMin === null)) silent += 1;
    else if (!rates.rateCovered) cut += 1;
  }
  const reasons: string[] = [];
  if (silent > 0) reasons.push(`${silent} of ${bodies.length} agents did not report.`);
  if (cut === 1) reasons.push('The record of 1 agent was read only in part.');
  if (cut > 1) reasons.push(`The records of ${cut} agents were read only in part.`);
  return reasons.join(' ');
}

// A zero of an agent that was only partly seen says nothing, so it is unknown as well.
function seenRate(perMin: number | null, covered: boolean): Rate {
  return perMin === null || (!covered && perMin === 0)
    ? UNSEEN
    : { perMin, isLowerBound: !covered };
}

function boundText({ perMin, isLowerBound }: Rate, write: (rate: number) => string): string {
  return perMin === null ? 'unknown' : `${isLowerBound ? '≥' : ''}${write(perMin)}`;
}

function wholeRateText(rate: number): string {
  const text = rateText(rate);
  return /^\d\d+\./.test(text) ? text.replace(/\.\d/, '') : text;
}

function rateText(rate: number): string {
  const scale = rate >= 1000000 ? 1000000 : rate >= 1000 ? 1000 : 1;
  const value = Math.floor((rate / scale) * (scale === 1 ? 1 : 10)) / (scale === 1 ? 1 : 10);
  return (
    (rate > 0 && value === 0 ? '<1' : String(value)) +
    (scale === 1000000 ? 'M' : scale === 1000 ? 'k' : '')
  );
}

function bodyReportsUsage(body: Pick<Body, 'contextUsed' | 'contextCapacity' | 'rates'>): boolean {
  return hasReportedContext([body]) || hasTokenRate(body);
}

function classifyAgentRecordFamily(
  body: Pick<Body, 'software' | 'modelName' | 'title'>,
): 'claude' | 'codex' | 'other' {
  const combined = `${body.software ?? ''} ${body.modelName ?? ''}`.toLowerCase();
  if (combined.includes('codex')) return 'codex';
  if (combined.includes('claude')) return 'claude';
  return 'other';
}
