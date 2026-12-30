/**
 * Pure factory totals, decision-station selection, and narrow branch summaries.
 * Imports ONLY `./routes.ts` and types from `../types.ts`.
 */

import type { Factory, Station } from '../types.ts';
import { orderedDiagramPhases } from './routes.ts';

export interface FactoryTotals {
  totalCards: number;
  placedCards: number;
  unclassifiedCount: number;
  boardOnlyCards: number;
  closedCards: number;
  doneCards: number;
  decisionCount: number;
  discrepancyCount: number;
}

export function factoryTotals(factory: Factory): FactoryTotals {
  let placedCards = 0;
  let boardOnlyCards = 0;
  let doneCards = 0;
  let decisionCount = 0;

  for (const station of factory.stations) {
    const count = station.cardIds.length;
    placedCards += count;
    if (station.role === 'done') {
      doneCards += count;
    } else if (station.role === 'decision') {
      decisionCount += count;
    } else if (station.role === 'unknown') {
      boardOnlyCards += count;
    }
  }

  let closedCards = 0;
  let discrepancyCount = 0;
  for (const card of factory.cards) {
    if (card.trackerState === 'closed') {
      closedCards += 1;
    }
    if (card.discrepancy !== null) {
      discrepancyCount += 1;
    }
  }

  return {
    totalCards: factory.cards.length,
    placedCards,
    unclassifiedCount: factory.unclassifiedCardIds.length,
    boardOnlyCards,
    closedCards,
    doneCards,
    decisionCount,
    discrepancyCount,
  };
}

/**
 * Returns every decision station (`role === 'decision'`) in board/blueprint order,
 * strictly excluding Parked (`role === 'parked'`) and non-decision lanes.
 */
export function decisionStations(factory: Factory): Station[] {
  return factory.stations.filter((station) => station.role === 'decision');
}

interface NarrowDecisionsBranchBreakdown {
  readonly decisions: number;
  readonly parked: number;
  readonly deadLetters: number;
  readonly other: number;
  readonly total: number;
  readonly label: string;
  readonly tooltip: string;
}

export interface NarrowBranchTabsSummary {
  readonly delivery: { readonly count: number; readonly label: string };
  readonly carving: { readonly count: number; readonly label: string };
  readonly decisions: NarrowDecisionsBranchBreakdown;
}

/**
 * Derives the three narrow-view factory branch tab labels and counts directly from station roles.
 * The third branch combines decisions, parked, dead letters (recovery), and any board-only/other
 * stations routed to that column; its label names every non-zero group counted in its total and
 * its tooltip breaks down every component (including zeroes and singular nouns) so the sum always matches.
 */
export function summarizeNarrowBranches(factory: Factory): NarrowBranchTabsSummary {
  const stationById = new Map<string, Station>(factory.stations.map((s) => [s.id, s]));
  const phases = orderedDiagramPhases(factory);

  let deliveryCount = 0;
  let carvingCount = 0;
  let decisions = 0;
  let parked = 0;
  let deadLetters = 0;
  let other = 0;

  for (const phase of phases) {
    for (const stationId of phase.stationIds) {
      const station = stationById.get(stationId);
      if (station === undefined) continue;
      const count = station.cardIds.length;
      if (phase.column === 'delivery') {
        deliveryCount += count;
      } else if (phase.column === 'carving') {
        carvingCount += count;
      } else if (station.role === 'decision') {
        decisions += count;
      } else if (station.role === 'parked') {
        parked += count;
      } else if (station.role === 'dlq') {
        deadLetters += count;
      } else {
        other += count;
      }
    }
  }

  const total = decisions + parked + deadLetters + other;
  const decisionsLabel =
    other > 0
      ? `Decisions, parked, recovery + other (${total})`
      : `Decisions, parked + recovery (${total})`;

  const tooltipParts = [
    `${decisions} ${decisions === 1 ? 'decision' : 'decisions'}`,
    `${parked} parked`,
    `${deadLetters} ${deadLetters === 1 ? 'dead letter' : 'dead letters'}`,
  ];
  if (other > 0) {
    tooltipParts.push(`${other} other`);
  }

  return {
    delivery: { count: deliveryCount, label: `Delivery (${deliveryCount})` },
    carving: { count: carvingCount, label: `Carving (${carvingCount})` },
    decisions: {
      decisions,
      parked,
      deadLetters,
      other,
      total,
      label: decisionsLabel,
      tooltip: tooltipParts.join(' · '),
    },
  };
}
