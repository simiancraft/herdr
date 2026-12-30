/**
 * Pure station view sampling, lane search filter, and scroll-anchor lookup.
 * Imports ONLY types from `../family.ts` and `../types.ts` (zero `herdr` or `gpui-kit` imports).
 */

import type { FamilySummary } from '../family.ts';
import type { Card, Factory, Station } from '../types.ts';

export interface StationViewResult {
  cards: readonly Card[];
  shown: readonly Card[];
  remainder: number;
  familyCount: number;
  hasParent: boolean;
  discrepancies: number;
}

export interface StationViewOptions {
  family?: FamilySummary | null;
  selectedCardId?: string | null;
  limit: number;
  cardsByStation?: ReadonlyMap<string, readonly Card[]>;
}

export function stationView(
  factory: Factory,
  station: Station,
  options: StationViewOptions,
): StationViewResult {
  let cards: readonly Card[];
  if (options.cardsByStation !== undefined) {
    cards = options.cardsByStation.get(station.id) ?? [];
  } else if (station.cardIds.length === 0) {
    cards = [];
  } else {
    const cardById = new Map<string, Card>();
    for (const card of factory.cards) {
      cardById.set(card.id, card);
    }
    const resolved: Card[] = [];
    for (const id of station.cardIds) {
      const card = cardById.get(id);
      if (card !== undefined) {
        resolved.push(card);
      }
    }
    cards = resolved;
  }

  const family = options.family ?? null;
  const parentIssueId = family?.parentIssueId ?? null;
  const familyChildIds = family !== null ? new Set<string>(family.childIssueIds) : null;

  let familyCount = 0;
  let hasParent = false;
  let discrepancies = 0;

  for (const card of cards) {
    if (card.discrepancy !== null) {
      discrepancies += 1;
    }
    if (family !== null) {
      if (parentIssueId !== null && card.id === parentIssueId) {
        hasParent = true;
      } else if (familyChildIds?.has(card.id)) {
        familyCount += 1;
      }
    }
  }

  const maxShown = Math.max(0, Math.floor(options.limit));
  const selectedId = options.selectedCardId ?? null;
  const shown: Card[] = [];
  const pickedIds = new Set<string>();

  // 1. Selected card first so it never disappears into `+remainder`.
  if (selectedId !== null && maxShown > 0) {
    for (const card of cards) {
      if (card.id === selectedId) {
        shown.push(card);
        pickedIds.add(card.id);
        break;
      }
    }
  }

  // 2. Highlighted family cards (parent epic + children) before unrelated cards.
  if (family !== null && shown.length < maxShown) {
    for (const card of cards) {
      if (shown.length >= maxShown) break;
      if (pickedIds.has(card.id)) continue;
      const isParentCard = parentIssueId !== null && card.id === parentIssueId;
      const isChildCard = familyChildIds?.has(card.id) ?? false;
      if (isParentCard || isChildCard) {
        shown.push(card);
        pickedIds.add(card.id);
      }
    }
  }

  // 3. Fill remaining slots up to `limit` in station order.
  if (shown.length < maxShown) {
    for (const card of cards) {
      if (shown.length >= maxShown) break;
      if (pickedIds.has(card.id)) continue;
      shown.push(card);
      pickedIds.add(card.id);
    }
  }

  return {
    cards,
    shown,
    remainder: Math.max(0, cards.length - shown.length),
    familyCount,
    hasParent,
    discrepancies,
  };
}

export function filterLane(
  cards: readonly Card[],
  query: string,
  searchTextById?: ReadonlyMap<string, string>,
): Card[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) {
    return [...cards];
  }

  const out: Card[] = [];
  for (const card of cards) {
    const precomputed = searchTextById?.get(card.id);
    if (precomputed !== undefined) {
      if (precomputed.includes(normalized)) {
        out.push(card);
      }
      continue;
    }

    const numText =
      card.number !== null ? `#${card.number}` : card.itemType === 'draft' ? 'draft' : '';
    if (
      (numText.length > 0 && numText.includes(normalized)) ||
      card.title.toLowerCase().includes(normalized) ||
      (card.waitReason?.toLowerCase().includes(normalized) ?? false)
    ) {
      out.push(card);
    }
  }
  return out;
}

/**
 * Finds the zero-based row index of `anchorCardId` within the currently filtered
 * lane cards, or returns `-1` when the anchor is null or filtered out.
 */
export function findLaneAnchorIndex(
  cards: readonly Card[],
  query: string,
  anchorCardId: string | null,
  searchTextById?: ReadonlyMap<string, string>,
): number {
  if (anchorCardId === null) return -1;
  const filtered = filterLane(cards, query, searchTextById);
  return filtered.findIndex((card) => card.id === anchorCardId);
}
