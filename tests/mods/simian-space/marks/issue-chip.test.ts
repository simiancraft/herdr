import { describe, expect, test } from 'bun:test';
import type { Card, IssueKind } from '../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { issueGlyphChip } = await importMod<{
  issueGlyphChip: (
    t: Record<string, string>,
    issue: Card,
    options: {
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

describe('marks/issue-chip', () => {
  test('renders the kind glyph, id, tooltip metadata, and stops click propagation', () => {
    const t = uiTokens();
    const cases: [IssueKind, string, string | undefined][] = [
      ['feature', '◆', t.link],
      ['fix', '●', t.working],
      ['test', '▲', t.done],
      ['refactor', '⬡', t.kindRefactor],
      ['docs', '▤', t.textMuted],
      ['unknown', '○', t.textDim],
    ];
    for (const [kind, glyph, color] of cases) {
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
      expect(collectText(chip)).toEqual([glyph]);
      expect(lastCallArg(chip, 'text_color')).toBe(color);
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
    expect(collectText(flagged)).toEqual(['◆', '⑂']);
    expect(lastCallArg(flagged, 'text_color')).toBe(t.cardFlag);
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
    expect(lastCallArg(selectedFlagged, 'text_color')).toBe(t.cardFlag);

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
    expect(lastCallArg(highlightedDiscrepancy, 'text_color')).toBe(t.discrepancy);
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
});
