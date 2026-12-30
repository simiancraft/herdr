import { describe, expect, test } from 'bun:test';
import {
  CARD_AGENT_UNAVAILABLE_TOOLTIP,
  formatCardFlagTag,
  formatCardHeaderTitle,
  formatCardNumber,
  formatCardPullRequest,
  formatCardRepository,
  formatCardRowTooltip,
  formatUnclassifiedTrayHeading,
  shouldHideQueueCardPrefix,
  summarizeCardExecutionFields,
} from '../../../../../src/mods/simian-space/model/format/card.ts';
import { formatNeedsYouCount } from '../../../../../src/mods/simian-space/model/format/fleet.ts';

describe('card formatters', () => {
  test('formats numbered cards, drafts, and redacted items without calling redacted items Draft', () => {
    expect(formatCardNumber(101)).toBe('#101');
    expect(formatCardNumber(0)).toBe('#0');
    expect(formatCardNumber(null)).toBe('Unnumbered');
    expect(formatCardNumber(null, 'issue')).toBe('Unnumbered');
    expect(formatCardNumber(null, 'pull-request')).toBe('Unnumbered');
    expect(formatCardNumber(null, 'draft')).toBe('Draft');
    expect(formatCardNumber(null, 'redacted')).toBe('Not visible');
    expect(formatCardNumber(42, 'pull-request')).toBe('#42');
  });

  test('Polish P4: formatCardRowTooltip combines reference and full title without duplicating hidden prefixes', () => {
    expect(
      formatCardRowTooltip(
        {
          number: 101,
          itemType: 'issue',
          title: 'Decision: retention policy for event bodies #1',
        },
        '#101',
      ),
    ).toBe('#101 · Decision: retention policy for event bodies #1');

    // Ambiguous repository-qualified reference
    expect(
      formatCardRowTooltip(
        { number: 42, itemType: 'pull-request', title: 'Clarify token refresh policy' },
        'example-org/api#42',
      ),
    ).toBe('example-org/api#42 · Clarify token refresh policy');

    // Draft without 'Draft' prefix keeps ref; draft/redacted with matching prefix omits duplicate
    expect(
      formatCardRowTooltip(
        { number: null, itemType: 'draft', title: 'Decide rollout order' },
        'Draft',
      ),
    ).toBe('Draft · Decide rollout order');
    expect(
      formatCardRowTooltip(
        { number: null, itemType: 'draft', title: 'Draft: rollout order' },
        'Draft',
      ),
    ).toBe('Draft: rollout order');
    expect(
      formatCardRowTooltip(
        { number: null, itemType: 'redacted', title: 'Not visible to this account' },
        'Not visible',
      ),
    ).toBe('Not visible to this account');

    // Unnumbered issue and blank edges
    expect(
      formatCardRowTooltip(
        { number: null, itemType: 'issue', title: 'Track migration' },
        'Unnumbered',
      ),
    ).toBe('Unnumbered · Track migration');
    expect(formatCardRowTooltip({ number: 7, itemType: 'issue', title: '   ' }, '#7')).toBe('#7');
    expect(formatCardRowTooltip({ number: 7, itemType: 'issue', title: 'Only title' }, '  ')).toBe(
      'Only title',
    );
  });

  test('card inspector field formatters never invent unassigned, none, or No live agent assigned', () => {
    expect(summarizeCardExecutionFields({ seatLabel: null, worktreePath: null })).toEqual({
      seat: null,
      worktree: null,
      unavailableLine: 'Not reported: seat, worktree',
    });
    expect(summarizeCardExecutionFields({ seatLabel: 'worker-2', worktreePath: null })).toEqual({
      seat: 'worker-2',
      worktree: null,
      unavailableLine: 'Not reported: worktree',
    });
    expect(
      summarizeCardExecutionFields({ seatLabel: 'worker-2', worktreePath: '/work/repo' }),
    ).toEqual({
      seat: 'worker-2',
      worktree: '/work/repo',
      unavailableLine: null,
    });

    expect(formatCardHeaderTitle(42, 'issue')).toBe('#42');
    expect(formatCardHeaderTitle(42, 'pull-request')).toBe('PR #42');
    expect(formatCardHeaderTitle(null, 'issue')).toBe('Unnumbered');
    expect(formatCardHeaderTitle(null, 'pull-request')).toBe('PR');
    expect(formatCardHeaderTitle(null, 'draft')).toBe('Draft');
    expect(formatCardHeaderTitle(null, 'redacted')).toBe('Not visible');

    // Queue prefix deduplication for fallback titles
    expect(
      shouldHideQueueCardPrefix({
        number: null,
        itemType: 'redacted',
        title: 'Not visible to this account',
      }),
    ).toBe(true);
    expect(
      shouldHideQueueCardPrefix({ number: null, itemType: 'draft', title: 'Draft item' }),
    ).toBe(true);
    expect(
      shouldHideQueueCardPrefix({
        number: null,
        itemType: 'draft',
        title: 'docs: release checklist',
      }),
    ).toBe(false);
    expect(
      shouldHideQueueCardPrefix({ number: 12, itemType: 'issue', title: 'Draft PR cleanup' }),
    ).toBe(false);

    expect(formatCardPullRequest({ itemType: 'issue', prNumber: 77 })).toEqual({
      text: '#77',
      muted: false,
    });
    expect(formatCardPullRequest({ itemType: 'issue', prNumber: null })).toEqual({
      text: 'None linked',
      muted: true,
    });
    expect(formatCardPullRequest({ itemType: 'pull-request', prNumber: null })).toEqual({
      text: 'Not applicable',
      muted: true,
    });
    expect(formatCardPullRequest({ itemType: 'draft', prNumber: null })).toEqual({
      text: 'Not applicable',
      muted: true,
    });
    expect(formatCardPullRequest({ itemType: 'redacted', prNumber: null })).toEqual({
      text: 'Unknown',
      muted: true,
    });

    expect(CARD_AGENT_UNAVAILABLE_TOOLTIP.toLowerCase()).not.toContain('assigned');

    // S2: derived board-lane flags use honest labels, never "urgent"
    expect(formatCardFlagTag('decision')).toBe('needs a decision');
    expect(formatCardFlagTag('discrepancy')).toBe('discrepancy');
    expect(formatCardFlagTag('dead-letter')).toBe('dead letter');
    expect(formatCardFlagTag(null)).toBeNull();
    for (const flag of ['decision', 'discrepancy', 'dead-letter'] as const) {
      expect(formatCardFlagTag(flag)?.toLowerCase()).not.toContain('urgent');
    }
  });

  test('formats Unclassified tray heading, card repository for drafts vs non-drafts, and agreeing needs-you count', () => {
    // M3: Unclassified tray heading
    expect(formatUnclassifiedTrayHeading(1)).toBe('Unclassified · 1 card with no matching station');
    expect(formatUnclassifiedTrayHeading(5)).toBe(
      'Unclassified · 5 cards with no matching station',
    );

    // M4: Draft has no repository; missing non-draft is Not reported
    expect(formatCardRepository({ itemType: 'draft', repository: null })).toBe('No repository');
    expect(formatCardRepository({ itemType: 'draft', repository: '   ' })).toBe('No repository');
    expect(formatCardRepository({ itemType: 'issue', repository: null })).toBe('Not reported');
    expect(formatCardRepository({ itemType: 'pull-request', repository: null })).toBe(
      'Not reported',
    );
    expect(formatCardRepository({ itemType: 'redacted', repository: null })).toBe('Not reported');
    expect(formatCardRepository({ itemType: 'issue', repository: 'acme/app' })).toBe('acme/app');

    // M5: Agreeing needs-you count
    expect(formatNeedsYouCount(0)).toBe('0 need you');
    expect(formatNeedsYouCount(1)).toBe('1 needs you');
    expect(formatNeedsYouCount(2)).toBe('2 need you');
  });
});
