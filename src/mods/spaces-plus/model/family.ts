/**
 * Pure epic family computation for Spaces Plus Factory view.
 * Imports ONLY types from `./types.ts` (zero `herdr` or `gpui-kit` imports).
 *
 * Guarantees:
 * - Parent is NEVER counted inside `highlighted` child counts (`containsParent` is separate).
 * - Children are matched via both `child.parentNumber === epicNumber` and
 *   `parent.childNumbers.includes(child.number)` without double-counting.
 * - Blocking dependencies are collected in `blockingNumbers`, strictly separate from parentage.
 */

import type { Card, Factory } from './types.ts';

interface FamilyStationBreakdown {
  stationId: string | null;
  stationLabel: string;
  /** Count of child issues in this station (excludes parent itself!). */
  highlighted: number;
  /** Total cards in this station. */
  total: number;
  /** True if the parent epic itself occupies this station. */
  containsParent: boolean;
}

export interface FamilySummary {
  epicNumber: number;
  parentIssueId: string | null;
  parentStationId: string | null;
  childIssueIds: string[];
  /** Distinct blocking dependency issue numbers referenced by the family (kept separate from parentage). */
  blockingNumbers: number[];
  byStation: FamilyStationBreakdown[];
}

export function computeFamily(factory: Factory, epicNumber: number): FamilySummary {
  const parentCard: Card | null = factory.cards.find((card) => card.number === epicNumber) ?? null;
  const parentIssueId = parentCard ? parentCard.id : null;
  const parentStationId = parentCard ? parentCard.stationId : null;

  const parentChildNumbers = new Set<number>(parentCard ? parentCard.childNumbers : []);
  const childIssueIds: string[] = [];
  const childIssueIdSet = new Set<string>();
  const childCards: Card[] = [];

  for (const card of factory.cards) {
    // Parent is never counted as its own child.
    if (parentCard !== null && card.id === parentCard.id) continue;
    if (card.number === epicNumber) continue;

    const matchesByParentField = card.parentNumber === epicNumber;
    const matchesByParentList = card.number !== null && parentChildNumbers.has(card.number);

    if ((matchesByParentField || matchesByParentList) && !childIssueIdSet.has(card.id)) {
      childIssueIdSet.add(card.id);
      childIssueIds.push(card.id);
      childCards.push(card);
    }
  }

  // Collect blocking dependencies strictly separate from parentage.
  const blockingSet = new Set<number>();
  if (parentCard !== null) {
    for (const blocker of parentCard.blockedByNumbers) {
      blockingSet.add(blocker);
    }
  }
  for (const child of childCards) {
    for (const blocker of child.blockedByNumbers) {
      blockingSet.add(blocker);
    }
  }
  const blockingNumbers = [...blockingSet].sort((a, b) => a - b);

  // Per-station breakdown in factory station order, plus Unclassified if applicable.
  const byStation: FamilyStationBreakdown[] = [];
  for (const station of factory.stations) {
    let highlighted = 0;
    for (const cardId of station.cardIds) {
      if (childIssueIdSet.has(cardId)) {
        highlighted += 1;
      }
    }
    const containsParent = parentCard !== null && parentStationId === station.id;
    if (highlighted > 0 || containsParent) {
      byStation.push({
        stationId: station.id,
        stationLabel: station.label,
        highlighted,
        total: station.cardIds.length,
        containsParent,
      });
    }
  }

  let unclassifiedHighlighted = 0;
  for (const cardId of factory.unclassifiedCardIds) {
    if (childIssueIdSet.has(cardId)) {
      unclassifiedHighlighted += 1;
    }
  }
  const unclassifiedContainsParent =
    parentCard !== null &&
    parentStationId === null &&
    factory.unclassifiedCardIds.includes(parentCard.id);

  if (unclassifiedHighlighted > 0 || unclassifiedContainsParent) {
    byStation.push({
      stationId: null,
      stationLabel: 'Unclassified',
      highlighted: unclassifiedHighlighted,
      total: factory.unclassifiedCardIds.length,
      containsParent: unclassifiedContainsParent,
    });
  }

  return {
    epicNumber,
    parentIssueId,
    parentStationId,
    childIssueIds,
    blockingNumbers,
    byStation,
  };
}
