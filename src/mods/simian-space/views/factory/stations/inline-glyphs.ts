/**
 * Compact inline glyph strip rendered inside each active factory station row.
 * Delegates each card glyph to `issueGlyphChip(..., { variant: 'inline' })`.
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { issueGlyphChip } from '../../../marks/issue-chip.ts';
import type { Card } from '../../../model/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { FactoryViewHandlers } from '../types.ts';

export interface InlineCardGlyphOptions {
  selectedCardId: string | null;
  familyCardIds: ReadonlySet<string> | null;
  ambiguousNumbers?: ReadonlySet<number> | undefined;
  onSelectIssue: FactoryViewHandlers['onSelectIssue'];
}

/** Renders the clickable inline glyph strip for a station's sampled cards. */
export function renderInlineCardGlyphs(
  t: UiTokens,
  factoryId: string,
  stationId: string,
  shown: readonly Card[],
  remainder: number,
  opts: InlineCardGlyphOptions,
): NativeElement {
  return h_flex()
    .items_center()
    .gap(SPACE.s2)
    .children(
      shown.map((card) => {
        const inFamily = opts.familyCardIds?.has(card.id) ?? false;
        return issueGlyphChip(t, card, {
          variant: 'inline',
          highlighted: inFamily,
          dimmed: opts.familyCardIds !== null && !inFamily,
          selected: opts.selectedCardId === card.id,
          ambiguousNumbers: opts.ambiguousNumbers,
          onClick: (cx) => opts.onSelectIssue(factoryId, card.id, stationId, cx),
        });
      }),
    )
    .when(remainder > 0, (el) =>
      el.child(
        div().pl(SPACE.s2).text_size(TEXT_SIZE.tag).text_color(t.textDim).child(`+${remainder}`),
      ),
    );
}
