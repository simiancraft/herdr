/**
 * Compact inline glyph strip rendered inside each active factory station row.
 * Keeps element count minimal (one clickable glyph slot per card plus optional remainder).
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatCardRefLabel } from '../../../model/family.ts';
import {
  formatCardFlagTag,
  formatCardNumber,
  formatCardRowTooltip,
} from '../../../model/format/card.ts';
import { factoryCardTone, ISSUE_KIND_PRESENTATION } from '../../../model/presentation.ts';
import type { Card } from '../../../model/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { CONTROL, OPACITY, RULE, SPACE, TEXT_SIZE, toneColor } from '../../../ui/tokens.ts';
import type { FactoryViewHandlers } from '../layout.ts';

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
    .children(shown.map((card) => renderCardGlyph(t, factoryId, stationId, card, opts)))
    .when(remainder > 0, (el) =>
      el.child(
        div().pl(SPACE.s2).text_size(TEXT_SIZE.tag).text_color(t.textDim).child(`+${remainder}`),
      ),
    );
}

function renderCardGlyph(
  t: UiTokens,
  factoryId: string,
  stationId: string,
  card: Card,
  opts: InlineCardGlyphOptions,
): NativeElement {
  const meta = ISSUE_KIND_PRESENTATION[card.kind];
  const selected = opts.selectedCardId === card.id;
  const inFamily = opts.familyCardIds?.has(card.id) ?? false;
  const dimmed = opts.familyCardIds !== null && !inFamily;
  const color = toneColor(t, factoryCardTone(card, inFamily));
  const refLabel =
    card.number !== null
      ? formatCardRefLabel(
          card.repository !== null ? `${card.repository}#${card.number}` : `#${card.number}`,
          card.repository,
          opts.ambiguousNumbers,
        )
      : formatCardNumber(card.number, card.itemType);
  const flagTag = formatCardFlagTag(card.flag);
  const baseTip = formatCardRowTooltip(card, refLabel);
  const tip = `${baseTip}${flagTag !== null ? ` (${flagTag})` : ''}`;

  const glyph = div()
    .id(`fg-${card.id}`)
    .w(card.isParent ? CONTROL.buttonSmH : CONTROL.glyphSlotW)
    .h(CONTROL.glyphSlotH)
    .flex()
    .items_center()
    .justify_center()
    .text_size(TEXT_SIZE.compact)
    .text_color(color)
    .cursor_pointer()
    .tooltip(tip)
    .when(inFamily, (el) => el.bg(t.familyFill))
    .when(selected && !inFamily, (el) => el.bg(t.cyanFill))
    .when(selected, (el) => el.border(RULE.hairline).border_color(t.cyan))
    .when(dimmed, (el) => el.opacity(OPACITY.dimmed))
    .hover((s) => s.bg(t.hoverBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      opts.onSelectIssue(factoryId, card.id, stationId, cx);
    })
    .child(meta.glyph);

  if (card.isParent) {
    glyph.gap(SPACE.s1).child(div().text_size(TEXT_SIZE.micro).text_color(t.link).child('⑂'));
  }
  return glyph;
}
