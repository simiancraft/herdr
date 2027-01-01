/**
 * Pure Factory station wording helpers for Simian Space: station metrics,
 * compact metric cells, pause banner, and presence notes.
 *
 * Imports ONLY canonical types from `../types.ts` and `./grammar.ts`.
 */

import type { Station, StationPresence } from '../types.ts';
import { formatCountNoun, formatUnavailableLine } from './grammar.ts';
import { formatShortAge } from './time.ts';

/**
 * Formats the oldest known Status placement age for a station queue:
 * - Empty queue (`cardCount <= 0`) -> `null` (omitted).
 * - Nonempty queue with a valid timestamp -> `'Oldest placement <age>'` (e.g. `'Oldest placement 3d'`).
 * - Nonempty queue with no valid timestamp -> `'Oldest placement unknown'`.
 */
export function formatOldestPlacement(
  oldestPlacedAtMs: number | null,
  cardCount: number,
  nowMs: number,
): string | null {
  if (cardCount <= 0) return null;
  const age = formatShortAge(oldestPlacedAtMs, nowMs);
  return age !== null ? `Oldest placement ${age}` : 'Oldest placement unknown';
}

/**
 * Formats the station inspector header subtitle so the count and oldest placement lead the line
 * (preventing the board name from clipping the age at narrow widths) and puts the board name in hover.
 */
export function formatStationInspectorSubtitle(input: {
  boardName: string;
  cardCount: number;
  oldestPlacedAtMs: number | null;
  nowMs: number;
  unavailable: boolean;
}): { text: string; tooltip: string } {
  const { boardName, cardCount, oldestPlacedAtMs, nowMs, unavailable } = input;
  if (unavailable) {
    return {
      text: 'Unavailable on board',
      tooltip: `${boardName} · Unavailable on board`,
    };
  }
  const countText = formatCountNoun(cardCount, 'card', 'cards');
  const oldest = formatOldestPlacement(oldestPlacedAtMs, cardCount, nowMs);
  const text = oldest !== null ? `${countText} · ${oldest}` : countText;
  return {
    text,
    tooltip: `${boardName} · ${text}`,
  };
}

/** Separates reported station metrics from wholly absent measurements. */
export function summarizeStationMetrics(metrics: Station['metrics']): {
  hasFlow: boolean;
  hasRetries: boolean;
  hasWaitShare: boolean;
  hasAny: boolean;
  unavailableLine: string | null;
} {
  const hasFlow = metrics.arrivals !== null && metrics.departures !== null;
  const hasRetries = metrics.retries !== null;
  const hasWaitShare = metrics.waitingShare !== null && metrics.waitingShare.trim().length > 0;
  const absent: string[] = [];
  if (!hasFlow) absent.push('flow');
  if (!hasRetries) absent.push('retries');
  if (!hasWaitShare) absent.push('wait share');
  return {
    hasFlow,
    hasRetries,
    hasWaitShare,
    hasAny: hasFlow || hasRetries || hasWaitShare,
    unavailableLine: formatUnavailableLine(absent),
  };
}

interface StationMetricCell {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

/**
 * Formats reported station metrics as compact side-by-side cells:
 * `'Arrivals / exits'`, `'Retries'`, and `'Wait share'`. Unreported metrics are omitted
 * and reported via `summarizeStationMetrics().unavailableLine`.
 */
export function formatStationMetricCells(
  metrics: Station['metrics'],
): readonly StationMetricCell[] {
  const summary = summarizeStationMetrics(metrics);
  const cells: StationMetricCell[] = [];
  if (summary.hasFlow) {
    cells.push({
      id: 'flow',
      label: 'Arrivals / exits',
      value: `${metrics.arrivals} / ${metrics.departures}`,
    });
  }
  if (summary.hasRetries) {
    cells.push({
      id: 'retries',
      label: 'Retries',
      value: String(metrics.retries),
    });
  }
  if (summary.hasWaitShare) {
    cells.push({
      id: 'wait-share',
      label: 'Wait share',
      value: metrics.waitingShare ?? '',
    });
  }
  return cells;
}

/** Formats a factory pause banner without inventing a reason when none is reported. */
export function formatPauseBanner(reason: string | null): string {
  if (reason === null) return '⏸ LINE PAUSED';
  const trimmed = reason.trim();
  return trimmed.length > 0 ? `⏸ LINE PAUSED · ${trimmed}` : '⏸ LINE PAUSED';
}

/**
 * Returns an explanatory banner when a factory station exists only on the board
 * or only in the blueprint, or `null` when both agree.
 */
export function formatPresenceNote(
  presence: StationPresence,
): { title: string; detail: string } | null {
  switch (presence) {
    case 'board-and-blueprint':
      return null;
    case 'board-only':
      return {
        title: 'UNMATCHED BY BLUEPRINT',
        detail:
          'This board status has no blueprint match. Its role is unknown, so discrepancy checks are skipped.',
      };
    case 'blueprint-only':
      return {
        title: 'UNAVAILABLE ON BOARD',
        detail: 'This station is defined in the blueprint but has no matching column on the board.',
      };
  }
}

/**
 * Formats the Station Queue header summary.
 * When a family filter is active and zero shown cards belong to the family, explicitly says
 * `"0 family matches · N shown"` (or `"0 family matches · M of N shown"` when search-filtered)
 * instead of implying all rows matched the active family.
 */
export function formatStationQueueSummary(input: {
  shown: number;
  total: number;
  familyActive: boolean;
  familyMatches: number;
}): string {
  const { shown, total, familyActive, familyMatches } = input;
  if (familyActive && familyMatches === 0) {
    return shown === total
      ? `0 family matches · ${shown} shown`
      : `0 family matches · ${shown} of ${total} shown`;
  }
  return `${shown} of ${total} shown`;
}

const KNOWN_EXIT_EVENTS: ReadonlyMap<string, string> = new Map([
  ['AGENT_FAILED', 'Agent failed'],
  ['ALL_CHILDREN_CLOSED', 'All children closed'],
  ['APPRAISED', 'Appraised'],
  ['APPRAISER_DISPATCHED', 'Appraiser dispatched'],
  ['BASE_MOVED_WHILE_WAITING', 'Base moved while waiting'],
  ['BLOCKER_CLOSED', 'Blocker closed'],
  ['BLOCKER_OPENED', 'Blocker opened'],
  ['BOUNDARY_REFUSED', 'Boundary refused'],
  ['CAP_REACHED', 'Cap reached'],
  ['CAUGHT_UP', 'Caught up'],
  ['CHECKS', 'Checks'],
  ['CLAIM_EXPIRED', 'Claim expired'],
  ['CLAIM_RELEASED', 'Claim released'],
  ['CODED', 'Coded'],
  ['CONFIRMED', 'Confirmed'],
  ['CONFLICT', 'Conflict'],
  ['CUT_CONFIRMED', 'Cut confirmed'],
  ['CUT_DISPUTED', 'Cut disputed'],
  ['CUT_PROPOSED', 'Cut proposed'],
  ['DISPATCHED', 'Dispatched'],
  ['DISPUTED', 'Disputed'],
  ['FINGERPRINT_CHANGED', 'Fingerprint changed'],
  ['FRONT_OF_QUEUE', 'Front of queue'],
  ['HEAD_MOVED', 'Head moved'],
  ['HOLD_REMOVED', 'Hold removed'],
  ['ISSUE_CHANGED_UNDER_REVIEW', 'Issue changed under review'],
  ['KNIFE_DISPATCHED', 'Knife dispatched'],
  ['KNIFE_VERDICT', 'Knife verdict'],
  ['LANDED_BY_HAND', 'Landed by hand'],
  ['LINE_GAVE_UP', 'Line gave up'],
  ['MERGED', 'Merged'],
  ['MERGE_UNREPORTED', 'Merge unreported'],
  ['OPINION_CONFIRMED', 'Opinion confirmed'],
  ['PANEL_HOLD', 'Panel hold'],
  ['PANEL_PROCEED', 'Panel proceed'],
  ['PAUSED_BY_TRUNK', 'Paused by trunk'],
  ['PAUSE_LIFTED', 'Pause lifted'],
  ['PERSON_DISPATCHED', 'Person dispatched'],
  ['PROOF_ONLY', 'Proof only'],
  ['PROOF_REFUSED', 'Proof refused'],
  ['PROVED', 'Proved'],
  ['PR_READY', 'PR ready'],
  ['PR_TO_DRAFT', 'PR to draft'],
  ['REDRIVEN', 'Redriven'],
  ['REOPENED', 'Reopened'],
  ['RESUMED', 'Resumed'],
  ['REVIEWED', 'Reviewed'],
  ['REVIEWER_DISPATCHED', 'Reviewer dispatched'],
  ['REVISITED', 'Revisited'],
  ['ROLLED_UP', 'Rolled up'],
  ['RUN_DIED', 'Run died'],
  ['SMOKE', 'Smoke'],
  ['SPAWN_COMPLETE', 'Spawn complete'],
  ['TRIAGED', 'Triaged'],
  ['UNDECLARED_WORK', 'Undeclared work'],
  ['WALKED', 'Walked'],
  ['WORKER_VERDICT', 'Worker verdict'],
  ['always', 'Always'],
]);

const KNOWN_EXIT_GUARDS: ReadonlyMap<string, string> = new Map([
  ['applyingRecord', 'applying record'],
  ['appraisalsUnderCap', 'appraisals under cap'],
  ['approvalStandsAtHead', 'approval stands at head'],
  ['attemptsUnderCap', 'attempts under cap'],
  ['behindBase', 'behind base'],
  ['blockerCompleted', 'blocker completed'],
  ['blockerOpen', 'blocker open'],
  ['carveRoundsUnderCap', 'carve rounds under cap'],
  ['carvesUnderCap', 'carves under cap'],
  ['checksGreen', 'checks green'],
  ['childlessRecord', 'childless record'],
  ['closeByAppraiser', 'appraiser proposed closure'],
  ['closeByWorker', 'worker proposed closure'],
  ['closesUnconfirmed', 'no confirmation required'],
  ['deadClaim', 'dead claim'],
  ['decisionDesignObjection', 'design objection'],
  ['decisionGatherMore', 'gather more evidence'],
  ['decisionMerge', 'merge decision'],
  ['decisionOversize', 'oversize decision'],
  ['decisionRerunReviewer', 'rerun reviewer'],
  ['decisionResolveConflict', 'resolve conflict'],
  ['decisionRetry', 'retry'],
  ['draftPr', 'draft PR'],
  ['firstCarving', 'first carving'],
  ['firstDisputedClose', 'first disputed close'],
  ['foreignClaimLive', 'foreign claim live'],
  ['hasOpenParent', 'has open parent'],
  ['isTrunk', 'is trunk'],
  ['issueClosed', 'issue closed'],
  ['issueClosedByMerge', 'issue closed by merge'],
  ['labelDeliberating', 'deliberating label'],
  ['labelDlqAppraise', 'appraisal DLQ label'],
  ['labelDlqCarve', 'carve DLQ label'],
  ['labelDlqLand', 'landing DLQ label'],
  ['labelDlqReview', 'review DLQ label'],
  ['labelDlqWork', 'work DLQ label'],
  ['labelNeedsDecision', 'needs decision label'],
  ['labelNeedsHuman', 'needs human label'],
  ['labelParked', 'parked label'],
  ['lineActive', 'line active'],
  ['liveRecord', 'live record'],
  ['movementOutsideClosure', 'movement outside closure'],
  ['netChangeIntact', 'net change intact'],
  ['noOpenPr', 'no open PR'],
  ['noVerdictYet', 'no verdict yet'],
  ['nothingRemains', 'nothing remains'],
  ['openChild', 'open child'],
  ['oversizedNoRecord', 'oversized without record'],
  ['ownClaimLive', 'own claim live'],
  ['panelAvailable', 'panel available'],
  ['panelStale', 'panel stale'],
  ['panelsUnderCap', 'panels under cap'],
  ['pausedByAncestor', 'paused by ancestor'],
  ['prExists', 'PR exists'],
  ['prMergedIssueOpen', 'PR merged, issue open'],
  ['readyPr', 'ready PR'],
  ['redrivesUnderCap', 'redrives under cap'],
  ['refreshesUnderCap', 'refreshes under cap'],
  ['releasedLabel', 'released label'],
  ['resuming', 'resuming'],
  ['reviewRoundsUnderCap', 'review rounds under cap'],
  ['sizedOverCeiling', 'sized over ceiling'],
  ['sizedWithinCeiling', 'sized within ceiling'],
  ['smokeConfigured', 'smoke configured'],
  ['smokePassed', 'smoke passed'],
  ['standingVerdictGatherMore', 'standing gather-more verdict'],
  ['standingVerdictMerge', 'standing merge verdict'],
  ['standingVerdictRejection', 'standing rejection verdict'],
  ['trunkFingerprintMoved', 'trunk fingerprint moved'],
  ['trustedVerdict', 'trusted verdict'],
  ['verdictAmend', 'amend verdict'],
  ['verdictExhausted', 'exhausted verdict'],
  ['verdictIndivisible', 'indivisible'],
  ['verdictIsClose', 'close verdict'],
  ['verdictMerge', 'merge verdict'],
  ['verdictNeedsDecision', 'needs decision'],
  ['verdictNeedsHuman', 'needs human'],
  ['verdictNothingLeft', 'nothing left'],
  ['verdictOutOfBandOverCeiling', 'out of band over ceiling'],
  ['verdictQuestion', 'question verdict'],
  ['verdictSmallEnough', 'small enough'],
  ['verdictStillGood', 'still good'],
  ['verdictTooUncertain', 'too uncertain'],
  ['walkPassed', 'walk passed'],
]);

/**
 * Humanizes a known blueprint exit condition (`EVENT` or `EVENT (guard1 and guard2)`) for display
 * while preserving the exact raw expression for hover tooltips.
 * Never invents wording: any event or guard code without a known entry returns `condition` as it is.
 */
export function formatExitCondition(condition: string): string {
  const trimmed = condition.trim();
  if (trimmed.length === 0) return condition;

  const match = /^([A-Za-z0-9_]+)(?:\s*\(([^()]+)\))?$/.exec(trimmed);
  if (!match) return condition;

  const eventCode = match[1];
  if (eventCode === undefined) return condition;
  const eventLabel = KNOWN_EXIT_EVENTS.get(eventCode);
  if (eventLabel === undefined) return condition;

  const guardExpr = match[2];
  if (guardExpr === undefined) {
    return eventLabel;
  }

  const guardLabel = humanizeGuardExpression(guardExpr);
  if (guardLabel === null) {
    return condition;
  }
  return `${eventLabel} · ${guardLabel}`;
}

/**
 * Formats the hover tooltip for a blueprint exit condition: carries the full wording first,
 * followed by the exact raw blueprint expression on a second line so cut-off labels can always
 * be read in words. Unfamiliar expressions kept verbatim by `formatExitCondition` are returned
 * once without duplication.
 */
export function formatExitConditionTooltip(condition: string): string {
  const worded = formatExitCondition(condition);
  return worded === condition ? condition : `${worded}\n${condition}`;
}

/** How many cards stand in a phase where people act, with those that wait for a decision first. */
export function formatPeoplePhase(cards: number, toDecide: number, short = false): string {
  if (short) return toDecide === 0 || toDecide === cards ? `${cards}` : `${toDecide} of ${cards}`;
  if (toDecide === 0) return formatCountNoun(cards, 'card', 'cards');
  // The same number twice says nothing new and takes the room of the phase's name.
  return toDecide === cards ? `${cards} to decide` : `${toDecide} of ${cards} to decide`;
}

function humanizeGuardExpression(guardExpr: string): string | null {
  const tokens = guardExpr.trim().split(/\s+(and|or)\s+/);
  if (tokens.length === 0) return null;

  const atoms: string[] = [];
  const ops: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === undefined) return null;
    if (i % 2 === 0) {
      const worded = KNOWN_EXIT_GUARDS.get(token);
      if (worded === undefined) return null;
      atoms.push(worded);
    } else {
      if (token !== 'and' && token !== 'or') return null;
      ops.push(token);
    }
  }

  if (atoms.length === 1) return atoms[0] ?? null;
  if (ops.every((op) => op === 'and')) {
    return atoms.length === 2 ? `${atoms[0]} and ${atoms[1]}` : atoms.join(', ');
  }
  if (ops.every((op) => op === 'or')) {
    return atoms.join(' or ');
  }

  let out = atoms[0] ?? '';
  for (let i = 0; i < ops.length; i += 1) {
    out += ` ${ops[i]} ${atoms[i + 1]}`;
  }
  return out;
}
