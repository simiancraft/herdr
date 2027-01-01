/**
 * Pure Factory board card wording helpers for Simian Space.
 * Takes the words for a kind from `../presentation.ts`.
 */

import { issueKindWords } from '../presentation.ts';
import type { Card, CardFlag, CardItemType } from '../types.ts';
import { formatCountNoun, formatUnavailableLine } from './grammar.ts';

/** Formats a board card number (`'#101'`), `'Not visible'` for redacted items, `'Draft'` for drafts, or `'Unnumbered'` otherwise. */
export function formatCardNumber(num: number | null, itemType?: CardItemType): string {
  if (num !== null) return `#${num}`;
  if (itemType === 'redacted') return 'Not visible';
  if (itemType === 'draft') return 'Draft';
  return 'Unnumbered';
}

/** Formats the card inspector header title, distinguishing pull requests (`'PR #42'`) and never mislabelling non-drafts as Draft. */
export function formatCardHeaderTitle(num: number | null, itemType?: CardItemType): string {
  if (num !== null) {
    return itemType === 'pull-request' ? `PR #${num}` : `#${num}`;
  }
  if (itemType === 'redacted') return 'Not visible';
  if (itemType === 'draft') return 'Draft';
  return itemType === 'pull-request' ? 'PR' : 'Unnumbered';
}

/**
 * Returns true when a numberless card's title already begins with its fallback prefix
 * (for example `'Not visible to this account'` or `'Draft item'`), avoiding duplicated
 * queue rows like `'Not visible Not visible to this account'` or `'Draft Draft item'`.
 */
export function shouldHideQueueCardPrefix(
  card: Pick<Card, 'number' | 'itemType' | 'title'>,
): boolean {
  if (card.number !== null) return false;
  const lower = card.title.trim().toLowerCase();
  if (card.itemType === 'redacted') {
    return lower.startsWith('not visible');
  }
  if (card.itemType === 'draft') {
    return lower.startsWith('draft');
  }
  return false;
}

/**
 * Formats the hover tooltip for a Factory station-queue or card row: full reference and full
 * title (`'#42 · Decision: retention policy #1'`, or `'owner/repo#42 · ...'` when qualified).
 * Avoids repeating a draft/redacted prefix already present at the start of `card.title`.
 */
export function formatCardRowTooltip(
  card: Pick<Card, 'number' | 'itemType' | 'title' | 'kind'>,
  refLabel: string,
  flagTag: string | null = null,
): string {
  const title = card.title.trim();
  const ref = refLabel.trim();
  const name =
    title.length === 0
      ? ref
      : ref.length === 0 || shouldHideQueueCardPrefix(card)
        ? title
        : `${ref} · ${title}`;
  const kind = issueKindWords(card.kind);
  return `${name} (${flagTag === null ? kind : `${kind} · ${flagTag}`})`;
}

/** Honest label for a derived board-lane mark (never invents a tracker priority like "urgent"). */
export function formatCardFlagTag(flag: CardFlag | null): string | null {
  switch (flag) {
    case 'discrepancy':
      return 'discrepancy';
    case 'decision':
      return 'needs a decision';
    case 'dead-letter':
      return 'dead letter';
    case null:
      return null;
  }
}

export const CARD_AGENT_UNAVAILABLE_TOOLTIP = 'Agent link unavailable in this version';

/** Formats the Factory unclassified tray heading honestly (`'Unclassified · 1 card with no matching station'`). */
export function formatUnclassifiedTrayHeading(count: number): string {
  return `Unclassified · ${formatCountNoun(count, 'card', 'cards')} with no matching station`;
}

/** Formats a card's repository: drafts have no repository, missing non-drafts are not reported. */
export function formatCardRepository(card: Pick<Card, 'itemType' | 'repository'>): string {
  if (card.repository !== null && card.repository.trim().length > 0) {
    return card.repository;
  }
  if (card.itemType === 'draft') {
    return 'No repository';
  }
  return 'Not reported';
}

/** Separates reported card seat/worktree fields from absent ones without inventing "unassigned" or "none". */
export function summarizeCardExecutionFields(card: Pick<Card, 'seatLabel' | 'worktreePath'>): {
  seat: string | null;
  worktree: string | null;
  unavailableLine: string | null;
} {
  const seat = card.seatLabel !== null && card.seatLabel.trim().length > 0 ? card.seatLabel : null;
  const worktree =
    card.worktreePath !== null && card.worktreePath.trim().length > 0 ? card.worktreePath : null;
  const absent: string[] = [];
  if (seat === null) absent.push('seat');
  if (worktree === null) absent.push('worktree');
  return {
    seat,
    worktree,
    unavailableLine: formatUnavailableLine(absent),
  };
}

/**
 * Formats a card's linked pull request honestly:
 * - Linked PR present -> `#N`
 * - Issue with no linked PR returned -> `None linked`
 * - Redacted item (not readable) -> `Unknown`
 * - Pull request card or draft (not an issue) -> `Not applicable`
 */
export function formatCardPullRequest(card: Pick<Card, 'itemType' | 'prNumber'>): {
  text: string;
  muted: boolean;
} {
  if (card.prNumber !== null) {
    return { text: `#${card.prNumber}`, muted: false };
  }
  if (card.itemType === 'issue') {
    return { text: 'None linked', muted: true };
  }
  if (card.itemType === 'redacted') {
    return { text: 'Unknown', muted: true };
  }
  return { text: 'Not applicable', muted: true };
}

export function unmatchedReason(cards: readonly Pick<Card, 'boardStatus'>[]) {
  const names = new Set<string>();
  let absent = 0,
    unknown = 0;
  for (const card of cards) {
    if (card.boardStatus === null) absent++;
    else if (card.boardStatus) {
      unknown++;
      names.add(card.boardStatus);
    }
  }
  const parts: string[] = [];
  if (absent)
    parts.push(
      absent === 1
        ? '1 card has no status on the board'
        : `${absent} cards have no status on the board`,
    );
  if (unknown)
    parts.push(
      `${unknown === 1 ? '1 card is' : `${unknown} cards are`} in unmapped columns (${[...names].join(', ')})`,
    );
  if (unknown + absent < cards.length)
    parts.push(formatUnclassifiedTrayHeading(cards.length - unknown - absent));
  return parts.join(' · ');
}
