/**
 * Pure repository-qualified card identity and epic family computation for Simian Space.
 * Imports ONLY types from `./types.ts` (zero `herdr` or `gpui-kit` imports).
 *
 * Guarantees:
 * - Card identity is `owner/repo#n` (never bare `#n`), so multi-repo boards sharing an
 *   issue number keep separate families, parent links, and jump targets.
 * - Parent is NEVER counted inside `highlighted` child counts (`containsParent` is separate).
 * - Blocking dependencies are collected in `blockingKeys` (`owner/repo#n`), strictly separate from parentage.
 */

import type { Card, Factory } from './types.ts';

/** Canonical case-normalized card key (`owner/repo#n`), or `#n` only when repository is absent. */
export function cardRefKey(repository: string | null, number: number | null): string | null {
  if (number === null) return null;
  const repo = repository?.trim().toLowerCase() ?? '';
  return repo.length > 0 ? `${repo}#${number}` : `#${number}`;
}

export function cardIdentityKey(card: Pick<Card, 'repository' | 'number'>): string | null {
  return cardRefKey(card.repository, card.number);
}

export function cardParentKey(
  card: Pick<Card, 'parentRepository' | 'parentNumber'>,
): string | null {
  return cardRefKey(card.parentRepository, card.parentNumber);
}

/**
 * Formats a canonical card ref as `#n` when unambiguous within `currentRepository`,
 * or `owner/repo#n` when the reference crosses repositories or its number is shared
 * across multiple repositories on the current board (`ambiguousNumbers`).
 */
export function formatCardRefLabel(
  key: string,
  currentRepository: string | null,
  ambiguousNumbers?: ReadonlySet<number>,
): string {
  const { repository, number } = parseCardRefKey(key);
  if (number === null) return key;
  const current = currentRepository?.trim().toLowerCase() ?? '';
  if (
    repository !== null &&
    (repository.toLowerCase() !== current || (ambiguousNumbers?.has(number) ?? false))
  ) {
    return `${repository}#${number}`;
  }
  return `#${number}`;
}

/** Canvas widths below this threshold use the compact family banner so nothing clips at 650 px. */
const COMPACT_FAMILY_BANNER_MAX_W = 600;

export function isCompactFamilyBanner(canvasWidth: number): boolean {
  return canvasWidth < COMPACT_FAMILY_BANNER_MAX_W;
}

/** Formats the family filter banner with singular/plural child count and qualified parent ref. */
export function formatFamilyBannerText(
  family: Pick<FamilySummary, 'familyKey' | 'childIssueIds'>,
  currentRepository: string | null,
  ambiguousNumbers?: ReadonlySet<number>,
  compact = false,
): string {
  const count = family.childIssueIds.length;
  const childWord = count === 1 ? 'child' : 'children';
  const ref = formatCardRefLabel(family.familyKey, currentRepository, ambiguousNumbers);
  if (compact) {
    return `⑂ Parent ${ref} · ${count} ${childWord}`;
  }
  return `⑂ Family filter · Parent ${ref} (${count} ${childWord} highlighted; unrelated work dimmed)`;
}

/**
 * Formats the gold family badge shared by phase headers and narrow branch tabs.
 * Keeps parent separate from child count (`'⑂ parent + N'`, `'⑂ parent'`, or `'⑂ N'`),
 * and returns `null` when neither parent nor any child is present.
 */
export function formatFamilyBadgeText(hasParent: boolean, childCount: number): string | null {
  if (!hasParent && childCount <= 0) return null;
  if (hasParent && childCount > 0) return `⑂ parent + ${childCount}`;
  if (hasParent) return '⑂ parent';
  return `⑂ ${childCount}`;
}

type ResolvedBlocker =
  | {
      kind: 'card';
      key: string;
      label: string;
      card: Card;
      stateLabel: 'Open' | 'Closed' | null;
    }
  | {
      kind: 'off-board';
      key: string;
      label: string;
    };

interface CardBlockersSummary {
  entries: ResolvedBlocker[];
  /** Right-hand count/completeness label, e.g. `'showing 10 of 14'`, `'2'`, or `'2 shown'`. */
  countLabel: string;
  /** True when the reported connection total exceeds the loaded entries. */
  truncated: boolean;
  totalReported: number | null;
}

/**
 * Resolves a card's reported `blockedByKeys` into board links and off-board text references.
 * - Qualifies every reference through `formatCardRefLabel` (cross-repo or ambiguous numbers).
 * - Links blockers present on this board and surfaces tracker state only when reported.
 * - Renders off-board references as plain text without claiming they are still open.
 * - Surfaces `'showing M of N'` when `blockedByTotal` exceeds loaded entries, and `'M shown'`
 *   when `blockedByTotal` is unknown so completeness is never implied.
 */
export function resolveCardBlockers(
  card: Pick<Card, 'repository' | 'blockedByKeys' | 'blockedByTotal'>,
  cardByKey: ReadonlyMap<string, Card>,
  ambiguousNumbers?: ReadonlySet<number>,
): CardBlockersSummary | null {
  const shownCount = card.blockedByKeys.length;
  const totalReported =
    card.blockedByTotal !== null &&
    Number.isInteger(card.blockedByTotal) &&
    card.blockedByTotal >= 0
      ? card.blockedByTotal
      : null;

  if (shownCount === 0 && (totalReported === null || totalReported === 0)) {
    return null;
  }

  const entries: ResolvedBlocker[] = card.blockedByKeys.map((key) => {
    const normalized = key.trim().toLowerCase();
    const blockerCard = cardByKey.get(normalized) ?? null;
    if (blockerCard !== null) {
      const displayKey =
        blockerCard.number !== null && blockerCard.repository !== null
          ? `${blockerCard.repository}#${blockerCard.number}`
          : key;
      const stateLabel =
        blockerCard.trackerState === 'open'
          ? 'Open'
          : blockerCard.trackerState === 'closed'
            ? 'Closed'
            : null;
      return {
        kind: 'card',
        key: normalized,
        label: formatCardRefLabel(displayKey, card.repository, ambiguousNumbers),
        card: blockerCard,
        stateLabel,
      };
    }
    return {
      kind: 'off-board',
      key: normalized,
      label: formatCardRefLabel(key, card.repository, ambiguousNumbers),
    };
  });

  const truncated = totalReported !== null && totalReported > shownCount;
  let countLabel: string;
  if (truncated) {
    countLabel = `showing ${shownCount} of ${totalReported}`;
  } else if (totalReported !== null && totalReported === shownCount) {
    countLabel = String(totalReported);
  } else {
    countLabel = `${shownCount} shown`;
  }

  return {
    entries,
    countLabel,
    truncated,
    totalReported,
  };
}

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
  familyKey: string;
  epicNumber: number | null;
  epicRepository: string | null;
  parentIssueId: string | null;
  parentStationId: string | null;
  childIssueIds: string[];
  /** O(1) lookup for `childIssueIds` (excludes parent), built once inside `computeFamily`. */
  childIssueIdSet: ReadonlySet<string>;
  /** O(1) lookup for all family members (parent + children), built once inside `computeFamily`. */
  memberIssueIdSet: ReadonlySet<string>;
  /** Distinct blocking dependency `owner/repo#n` keys referenced by the family (kept separate from parentage). */
  blockingKeys: string[];
  byStation: FamilyStationBreakdown[];
}

export function computeFamily(factory: Factory, familyKey: string): FamilySummary {
  const normalizedKey = familyKey.trim().toLowerCase();
  const parsedRef = parseCardRefKey(normalizedKey);
  const parentCard: Card | null =
    factory.cards.find((card) => cardIdentityKey(card) === normalizedKey) ?? null;
  const parentIssueId = parentCard ? parentCard.id : null;
  const parentStationId = parentCard ? parentCard.stationId : null;

  const parentChildKeys = new Set<string>(
    parentCard ? parentCard.childKeys.map((k) => k.trim().toLowerCase()) : [],
  );
  const childIssueIds: string[] = [];
  const childIssueIdSet = new Set<string>();
  const childCards: Card[] = [];

  for (const card of factory.cards) {
    const key = cardIdentityKey(card);
    // Parent is never counted as its own child.
    if (parentCard !== null && card.id === parentCard.id) continue;
    if (key !== null && key === normalizedKey) continue;

    const matchesByParentField = cardParentKey(card) === normalizedKey;
    const matchesByParentList = key !== null && parentChildKeys.has(key);

    if ((matchesByParentField || matchesByParentList) && !childIssueIdSet.has(card.id)) {
      childIssueIdSet.add(card.id);
      childIssueIds.push(card.id);
      childCards.push(card);
    }
  }

  // Collect blocking dependencies strictly separate from parentage, keyed by owner/repo#n.
  const blockingSet = new Set<string>();
  if (parentCard !== null) {
    for (const blocker of parentCard.blockedByKeys) {
      blockingSet.add(blocker);
    }
  }
  for (const child of childCards) {
    for (const blocker of child.blockedByKeys) {
      blockingSet.add(blocker);
    }
  }
  const blockingKeys = [...blockingSet].sort((a, b) => a.localeCompare(b));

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

  const memberIssueIdSet = new Set<string>(childIssueIdSet);
  if (parentIssueId !== null) {
    memberIssueIdSet.add(parentIssueId);
  }

  return {
    familyKey: normalizedKey,
    epicNumber: parentCard?.number ?? parsedRef.number,
    epicRepository: parentCard?.repository ?? parsedRef.repository,
    parentIssueId,
    parentStationId,
    childIssueIds,
    childIssueIdSet,
    memberIssueIdSet,
    blockingKeys,
    byStation,
  };
}

function parseCardRefKey(key: string): { repository: string | null; number: number | null } {
  const trimmed = key.trim();
  const hash = trimmed.lastIndexOf('#');
  if (hash < 0) return { repository: null, number: null };
  const repoPart = trimmed.slice(0, hash).trim();
  const numPart = Number(trimmed.slice(hash + 1));
  return {
    repository: repoPart.length > 0 ? repoPart : null,
    number: Number.isInteger(numPart) ? numPart : null,
  };
}
