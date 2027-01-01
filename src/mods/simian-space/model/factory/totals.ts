/**
 * Pure factory totals, decision-station selection, and narrow branch summaries.
 * Imports ONLY `./routes.ts`, `../family.ts`, and types from `../types.ts`.
 */

import type { FamilySummary } from '../family.ts';
import { formatFamilyBadgeText } from '../family.ts';
import type { Card, Factory, Station } from '../types.ts';
import { orderedDiagramPhases } from './routes.ts';

interface FactoryTotals {
  totalCards: number;
  placedCards: number;
  unclassifiedCount: number;
  boardOnlyCards: number;
  decisionCount: number;
  discrepancyCount: number;
}

export function needsDecision(role: Station['role'] | undefined, state: Card['trackerState']) {
  return role === 'decision' && state === 'open';
}

export function openDecisions(stations: readonly Station[], cards: readonly Card[]) {
  const roles = new Map(stations.map((st) => [st.id, st.role]));
  let count = 0;
  for (const c of cards)
    if (c.stationId !== null && needsDecision(roles.get(c.stationId), c.trackerState)) count++;
  return count;
}

export function stationCountLabel(station: Station, cards: readonly Card[], short = false) {
  const count = station.cardIds.length;
  const open = cards.filter((c) => c.stationId === station.id && c.trackerState === 'open').length;
  if (short) return count === open ? `${count}` : `${open} of ${count} open`;
  const noun = count === 1 ? 'card' : 'cards';
  return `${count} ${noun}${count !== open ? ` · ${open} open` : ''}`;
}

export function overviewRoles(stations: readonly Station[]) {
  const present = stations.filter((s) => s.presence !== 'blueprint-only');
  return {
    ...(present.some((s) => s.role === 'decision') ? { hasDecision: true } : {}),
    ...(present.some((s) => s.role === 'parked') ? { openParked: 0 } : {}),
  };
}

/** Count open work once, including open cards awaiting a person. */
export function overviewCounts(factory: Factory) {
  let open = 0;
  const review = openDecisions(factory.stations, factory.cards);
  let unknown = 0;
  for (const card of factory.cards) {
    if (card.trackerState === 'unknown') unknown++;
    if (card.trackerState !== 'open') continue;
    open++;
  }
  return { open, review, unknown };
}

export function factoryTotals(factory: Factory): FactoryTotals {
  let placedCards = 0;
  let boardOnlyCards = 0;
  const decisionCount = openDecisions(factory.stations, factory.cards);

  for (const station of factory.stations) {
    const count = station.cardIds.length;
    placedCards += count;
    if (station.role === 'unknown') {
      boardOnlyCards += count;
    }
  }

  let discrepancyCount = 0;
  for (const card of factory.cards) {
    if (card.discrepancy !== null) {
      discrepancyCount += 1;
    }
  }

  return {
    totalCards: factory.cards.length,
    placedCards,
    unclassifiedCount: factory.unclassifiedCardIds.length,
    boardOnlyCards,
    decisionCount,
    discrepancyCount,
  };
}

/**
 * Decision counts for the top-bar slot: the current factory alone, or every factory summed.
 * `unread` counts factories that were never read, that is no summary and no cards yet.
 */
export function decisionTotal(
  factories: readonly Factory[],
  current: Factory | null,
): { count: number; unread: number } {
  if (current !== null) return { count: current.decisionCount, unread: 0 };
  let count = 0;
  let unread = 0;
  for (const factory of factories) {
    count += factory.decisionCount;
    if (factory.summary === null && factory.cards.length === 0) unread += 1;
  }
  return { count, unread };
}

export function decisionBadge(factories: readonly Factory[], current: Factory | null) {
  const { count, unread } = decisionTotal(factories, current);
  if (current) {
    if (current.summary === null && !current.cards.length) return null;
    return {
      count,
      unread,
      hint: 'Factory cards awaiting decision (kept separate from live agent alerts)',
    };
  }
  if (unread === factories.length) return null;
  const hint = `Cards awaiting decision in all factories · ${factories.length - unread} of ${factories.length} read`;
  return { count, unread, hint };
}

/**
 * Returns every decision station (`role === 'decision'`) in board/blueprint order,
 * strictly excluding Parked (`role === 'parked'`) and non-decision lanes.
 */
export function decisionStations(factory: Factory): Station[] {
  return factory.stations.filter((station) => station.role === 'decision');
}

interface NarrowBranchFamilySummary {
  readonly familyChildCount: number;
  readonly hasFamilyParent: boolean;
  readonly familyBadge: string | null;
}

interface NarrowDeliveryBranchSummary extends NarrowBranchFamilySummary {
  readonly active: number;
  readonly done: number;
  readonly count: number;
  readonly label: string;
  readonly tooltip: string;
}

interface NarrowCarvingBranchSummary extends NarrowBranchFamilySummary {
  readonly count: number;
  readonly label: string;
}

interface NarrowDecisionsBranchBreakdown extends NarrowBranchFamilySummary {
  readonly decisions: number;
  readonly parked: number;
  readonly deadLetters: number;
  readonly panel: number;
  readonly other: number;
  readonly total: number;
  readonly label: string;
  readonly tooltip: string;
}

interface NarrowBranchTabsSummary {
  readonly delivery: NarrowDeliveryBranchSummary;
  readonly carving: NarrowCarvingBranchSummary;
  readonly decisions: NarrowDecisionsBranchBreakdown;
}

interface BranchFamilyCounter {
  childCount: number;
  hasParent: boolean;
}

/**
 * Derives the three narrow-view factory branch tab labels, tooltips, counts, and optional family
 * match badges directly from station roles.
 * - Delivery separates active work from Done (`station.role === 'done'`) in both label and tooltip.
 * - The third branch combines decisions, parked, dead letters (recovery), and any board-only/other
 *   stations routed to that column; its label names every non-zero group counted in its total and
 *   its tooltip breaks down every component (including zeroes and singular nouns) so the sum always matches.
 * - When `family` is active, each branch counts matching family children separately from the parent,
 *   using the same badge wording as phase headers (`null` when zero matches).
 */
export function summarizeNarrowBranches(
  factory: Factory,
  family: FamilySummary | null = null,
): NarrowBranchTabsSummary {
  const stationById = new Map<string, Station>(factory.stations.map((s) => [s.id, s]));
  const phases = orderedDiagramPhases(factory);

  let deliveryActive = 0;
  let deliveryDone = 0;
  let carvingCount = 0;
  const decisions = factory.summary?.review ?? openDecisions(factory.stations, factory.cards);
  let parked = 0;
  let deadLetters = 0;
  let panel = 0;
  let other = 0;
  let atDecisionStations = 0;

  const deliveryFamily: BranchFamilyCounter = { childCount: 0, hasParent: false };
  const carvingFamily: BranchFamilyCounter = { childCount: 0, hasParent: false };
  const decisionsFamily: BranchFamilyCounter = { childCount: 0, hasParent: false };

  for (const phase of phases) {
    for (const stationId of phase.stationIds) {
      const station = stationById.get(stationId);
      if (station === undefined) continue;
      const count = station.previewCount ?? station.cardIds.length;
      if (phase.column === 'delivery') {
        if (station.role === 'done') {
          deliveryDone += count;
        } else {
          deliveryActive += count;
        }
        accumulateBranchFamily(deliveryFamily, station.cardIds, family);
      } else if (phase.column === 'carving') {
        carvingCount += count;
        accumulateBranchFamily(carvingFamily, station.cardIds, family);
      } else {
        if (station.role === 'decision') {
          atDecisionStations += count;
        } else if (station.role === 'parked') {
          parked += count;
        } else if (station.role === 'dlq') {
          deadLetters += count;
        } else if (phase.id === 'phase-panel') {
          panel += count;
        } else {
          other += count;
        }
        accumulateBranchFamily(decisionsFamily, station.cardIds, family);
      }
    }
  }

  const deliveryCount = deliveryActive + deliveryDone;
  const deliveryLabel =
    deliveryDone > 0
      ? `Delivery (${deliveryActive} · ${deliveryDone} Done)`
      : `Delivery (${deliveryActive})`;
  const deliveryTooltip = `${deliveryActive} active · ${deliveryDone} Done`;

  other += Math.max(0, atDecisionStations - decisions);
  const total = decisions + parked + deadLetters + panel + other;
  const decisionsLabel =
    panel > 0 && other > 0
      ? `Decisions, panel, parked, recovery + other (${total})`
      : panel > 0
        ? `Decisions, panel, parked + recovery (${total})`
        : other > 0
          ? `Decisions, parked, recovery + other (${total})`
          : `Decisions, parked + recovery (${total})`;

  const tooltipParts = [
    `${decisions} ${decisions === 1 ? 'decision' : 'decisions'}`,
    `${parked} parked`,
    `${deadLetters} ${deadLetters === 1 ? 'dead letter' : 'dead letters'}`,
  ];
  if (panel > 0) {
    tooltipParts.push(`${panel} panel`);
  }
  if (other > 0) {
    tooltipParts.push(`${other} other`);
  }

  return {
    delivery: {
      active: deliveryActive,
      done: deliveryDone,
      count: deliveryCount,
      label: deliveryLabel,
      tooltip: deliveryTooltip,
      ...finishBranchFamily(deliveryFamily),
    },
    carving: {
      count: carvingCount,
      label: `Carving (${carvingCount})`,
      ...finishBranchFamily(carvingFamily),
    },
    decisions: {
      decisions,
      parked,
      deadLetters,
      panel,
      other,
      total,
      label: decisionsLabel,
      tooltip: tooltipParts.join(' · '),
      ...finishBranchFamily(decisionsFamily),
    },
  };
}

function accumulateBranchFamily(
  counter: BranchFamilyCounter,
  cardIds: readonly string[],
  family: FamilySummary | null,
): void {
  if (family === null) return;
  const parentIssueId = family.parentIssueId;
  for (const cardId of cardIds) {
    if (parentIssueId !== null && cardId === parentIssueId) {
      counter.hasParent = true;
    } else if (family.childIssueIdSet.has(cardId)) {
      counter.childCount += 1;
    }
  }
}

function finishBranchFamily(counter: BranchFamilyCounter): NarrowBranchFamilySummary {
  return {
    familyChildCount: counter.childCount,
    hasFamilyParent: counter.hasParent,
    familyBadge: formatFamilyBadgeText(counter.hasParent, counter.childCount),
  };
}
