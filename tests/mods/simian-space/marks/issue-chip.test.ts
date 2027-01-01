import { describe, expect, test } from 'bun:test';
import type { Card, IssueKind } from '../../../../src/mods/simian-space/model/types.ts';
import {
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  signsOf,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { issueGlyphChip } = await importMod<{
  issueGlyphChip: (
    t: Record<string, string>,
    issue: Card,
    options: {
      variant?: 'chip' | 'inline';
      highlighted: boolean;
      dimmed: boolean;
      selected: boolean;
      ambiguousNumbers?: ReadonlySet<number>;
      onClick: (cx: unknown) => void;
    },
  ) => RecordedNode;
}>('marks/issue-chip.ts');

function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    id: 'card-1',
    itemType: 'issue',
    repository: 'example/app',
    number: 42,
    title: 'Add keyboard focus path',
    kind: 'feature',
    kindSource: 'label',
    stationId: null,
    trackerState: 'open',
    discrepancy: null,
    flag: null,
    isParent: false,
    parentRepository: null,
    parentNumber: null,
    childKeys: [],
    childrenReported: null,
    blockedByKeys: [],
    blockedByTotal: null,
    waitReason: null,
    placedAtMs: null,
    seatLabel: null,
    bodyId: null,
    worktreePath: null,
    prNumber: null,
    prUrl: null,
    url: null,
    latestEvidence: null,
    ...overrides,
  };
}

/** The color of the kind: of its drawing, or of the ring where the kind is unknown. */
const markColor = (slot: RecordedNode): unknown => {
  const mark = slot.childNodes[0] as RecordedNode;
  return mark.kind === 'svg'
    ? lastCallArg(mark, 'text_color')
    : lastCallArg(mark.childNodes[0] as RecordedNode, 'border_color');
};

describe('marks/issue-chip', () => {
  test('renders the mark of its kind, id, tooltip metadata, and stops click propagation', () => {
    const t = uiTokens();
    const cases: [IssueKind, string, string | undefined][] = [
      ['feature', '[kind-feature]', t.link],
      ['fix', '[kind-fix]', t.working],
      ['test', '[kind-test]', t.done],
      ['refactor', '[kind-refactor]', t.kindRefactor],
      ['docs', '[kind-docs]', t.textMuted],
      ['unknown', '', t.textDim],
    ];
    for (const [kind, sign, color] of cases) {
      let clicked = 0;
      const chip = issueGlyphChip(t, makeCard({ id: `c-${kind}`, kind }), {
        highlighted: false,
        dimmed: false,
        selected: false,
        onClick: () => {
          clicked += 1;
        },
      });
      expect(chip.idName).toBe(`glyph-c-${kind}`);
      expect(signsOf(chip)).toBe(sign);
      expect(markColor(chip)).toBe(color);
      expect(lastCallArg(chip, 'border_color')).toBe(t.hairline);
      expect(lastCallArg(chip, 'bg')).toBe(t.cardBg);
      expect(lastCallArg(chip, 'opacity')).toBeUndefined();

      const cx = makeFakeContext();
      let stopped = false;
      cx.stop_propagation = () => {
        stopped = true;
      };
      chip.onClick?.({ click_count: 1 }, cx);
      expect(stopped).toBe(true);
      expect(clicked).toBe(1);
    }
  });

  test('applies selected, highlighted, discrepancy, and flag colors, border priority, dimming, and parent mark', () => {
    const t = uiTokens();

    const flagged = issueGlyphChip(
      t,
      makeCard({ flag: 'decision', isParent: true, kindSource: 'issue-type' }),
      {
        highlighted: false,
        dimmed: true,
        selected: false,
        onClick: () => {},
      },
    );
    expect(signsOf(flagged)).toBe('[kind-feature] [branch]');
    expect(markColor(flagged)).toBe(t.cardFlag);
    expect(lastCallArg(flagged, 'border_color')).toBe(t.cardFlag);
    expect(lastCallArg(flagged, 'opacity')).toBe(0.28);
    expect(flagged.tooltipText).toBe(
      '#42 Add keyboard focus path (Feature · issue-type · needs a decision)',
    );

    const selectedFlagged = issueGlyphChip(t, makeCard({ flag: 'decision' }), {
      highlighted: false,
      dimmed: false,
      selected: true,
      onClick: () => {},
    });
    expect(lastCallArg(selectedFlagged, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(selectedFlagged, 'bg')).toBe(t.cyanFill);
    expect(markColor(selectedFlagged)).toBe(t.cardFlag);

    const highlightedDiscrepancy = issueGlyphChip(
      t,
      makeCard({ discrepancy: 'Closed while in Work', number: null, itemType: 'draft' }),
      {
        highlighted: true,
        dimmed: false,
        selected: false,
        onClick: () => {},
      },
    );
    expect(lastCallArg(highlightedDiscrepancy, 'border_color')).toBe(t.familyHighlight);
    expect(lastCallArg(highlightedDiscrepancy, 'bg')).toBe(t.familyFill);
    expect(markColor(highlightedDiscrepancy)).toBe(t.discrepancy);
    expect(highlightedDiscrepancy.tooltipText).toContain('Draft');
  });

  test('disambiguates ambiguous issue numbers with repository prefix in the tooltip', () => {
    const t = uiTokens();
    const chip = issueGlyphChip(t, makeCard({ repository: 'example/api', number: 42 }), {
      highlighted: false,
      dimmed: false,
      selected: false,
      ambiguousNumbers: new Set([42]),
      onClick: () => {},
    });
    expect(chip.tooltipText).toStartWith('example/api#42 ');
  });

  test('inline variant renders compact station glyph slot, row tooltip, precedence, dimming, parent mark, and click stop', () => {
    const t = uiTokens();
    let clicked = 0;

    const plain = issueGlyphChip(t, makeCard({ id: 'inline-plain', kind: 'feature' }), {
      variant: 'inline',
      highlighted: false,
      dimmed: false,
      selected: false,
      onClick: () => {
        clicked += 1;
      },
    });
    expect(plain.idName).toBe('fg-inline-plain');
    expect(signsOf(plain)).toBe('[kind-feature]');
    expect(lastCallArg(plain, 'w')).toBe(16);
    expect(lastCallArg(plain, 'h')).toBe(18);
    expect(markColor(plain)).toBe(t.link);
    expect(lastCallArg(plain, 'bg')).toBeUndefined();
    expect(lastCallArg(plain, 'border_color')).toBeUndefined();
    expect(lastCallArg(plain, 'opacity')).toBeUndefined();
    expect(plain.tooltipText).toBe('#42 · Add keyboard focus path (Feature)');

    const cx = makeFakeContext();
    let stopped = false;
    cx.stop_propagation = () => {
      stopped = true;
    };
    plain.onClick?.({ click_count: 1 }, cx);
    expect(stopped).toBe(true);
    expect(clicked).toBe(1);

    const parentSelected = issueGlyphChip(
      t,
      makeCard({
        id: 'inline-parent',
        repository: 'example/api',
        number: 42,
        isParent: true,
        flag: 'decision',
      }),
      {
        variant: 'inline',
        highlighted: false,
        dimmed: true,
        selected: true,
        ambiguousNumbers: new Set([42]),
        onClick: () => {},
      },
    );
    expect(parentSelected.idName).toBe('fg-inline-parent');
    expect(signsOf(parentSelected)).toBe('[kind-feature] [branch]');
    expect(lastCallArg(parentSelected, 'w')).toBe(32);
    expect(markColor(parentSelected)).toBe(t.cardFlag);
    expect(lastCallArg(parentSelected, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(parentSelected, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(parentSelected, 'opacity')).toBe(0.32);
    expect(parentSelected.tooltipText).toBe(
      'example/api#42 · Add keyboard focus path (Feature · needs a decision)',
    );

    const highlightedSelected = issueGlyphChip(
      t,
      makeCard({ id: 'inline-fam', kind: 'fix', number: null, itemType: 'draft' }),
      {
        variant: 'inline',
        highlighted: true,
        dimmed: false,
        selected: true,
        onClick: () => {},
      },
    );
    expect(markColor(highlightedSelected)).toBe(t.familyHighlight);
    expect(lastCallArg(highlightedSelected, 'bg')).toBe(t.familyFill);
    expect(lastCallArg(highlightedSelected, 'border_color')).toBe(t.cyan);
    expect(highlightedSelected.tooltipText).toBe('Draft · Add keyboard focus path (Fix)');
  });
});
