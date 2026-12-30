import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { issueGlyphChip } from '../../marks/issue-chip.ts';
import { formatCardRefLabel } from '../../model/family.ts';
import {
  formatCardFlagTag,
  formatCardNumber,
  formatCardRowTooltip,
  formatUnclassifiedTrayHeading,
} from '../../model/format/card.ts';
import { factoryCardTone, ISSUE_KIND_PRESENTATION } from '../../model/presentation.ts';
import { sampleWithPriority } from '../../model/select/sample.ts';
import type { Card, Factory } from '../../model/types.ts';
import { toneColor, type UiTokens } from '../../ui/tokens.ts';
import type { FactoryViewHandlers } from './layout.ts';

const UNCLASSIFIED_CHIP_LIMIT = 16;

/**
 * Compact inline glyph row rendered inside each active factory station row.
 * Keeps element count minimal (one 16x18 clickable div per card + optional +remainder).
 */
export function renderInlineCardGlyphs(
  t: UiTokens,
  factoryId: string,
  stationId: string,
  shown: readonly Card[],
  remainder: number,
  opts: {
    selectedCardId: string | null;
    familyCardIds: ReadonlySet<string> | null;
    ambiguousNumbers?: ReadonlySet<number> | undefined;
    onSelectIssue: FactoryViewHandlers['onSelectIssue'];
  },
): NativeElement {
  return h_flex()
    .items_center()
    .gap(2)
    .children(
      shown.map((card) => {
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
          .w(card.isParent ? 26 : 16)
          .h(18)
          .flex()
          .items_center()
          .justify_center()
          .text_size(11.5)
          .text_color(color)
          .cursor_pointer()
          .tooltip(tip)
          .when(inFamily, (el) => el.bg(t.familyFill))
          .when(selected && !inFamily, (el) => el.bg(t.cyanFill))
          .when(selected, (el) => el.border(1).border_color(t.cyan))
          .when(dimmed, (el) => el.opacity(0.32))
          .hover((s) => s.bg(t.hoverBg))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            opts.onSelectIssue(factoryId, card.id, stationId, cx);
          })
          .child(meta.glyph);
        if (card.isParent) {
          glyph.gap(1).child(div().text_size(9.5).text_color(t.link).child('⑂'));
        }
        return glyph;
      }),
    )
    .when(remainder > 0, (el) =>
      el.child(div().pl(2).text_size(10.5).text_color(t.textDim).child(`+${remainder}`)),
    );
}

/**
 * Unclassified tray for board items that do not match any station on this board.
 * Uses lilac discrepancy tokens (`t.discrepancy`) and never attention amber (`t.blocked`).
 */
export function renderUnclassifiedTray(
  t: UiTokens,
  factory: Factory,
  unclassifiedCards: readonly Card[],
  opts: {
    selected: boolean;
    selectedCardId: string | null;
    familyCardIds: ReadonlySet<string> | null;
    ambiguousNumbers?: ReadonlySet<number> | undefined;
    handlers: FactoryViewHandlers;
  },
): NativeElement {
  const { shown, remainder } = sampleWithPriority(
    unclassifiedCards,
    UNCLASSIFIED_CHIP_LIMIT,
    (card) => opts.familyCardIds?.has(card.id) ?? false,
    { isSelected: (card) => opts.selectedCardId !== null && card.id === opts.selectedCardId },
  );

  return v_flex()
    .id(`station-unclassified-${factory.id}`)
    .w_full()
    .bg(t.panelBg)
    .border(opts.selected ? 2 : 1)
    .border_color(opts.selected ? t.cyan : t.discrepancy)
    .p(10)
    .gap(8)
    .cursor_pointer()
    .hover((s) => s.bg(t.panelDenseBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      opts.handlers.onSelectUnclassified(factory.id, cx);
    })
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(8)
        .child(
          div()
            .text_size(12)
            .font_semibold()
            .text_color(t.discrepancy)
            .child(formatUnclassifiedTrayHeading(unclassifiedCards.length)),
        )
        .child(
          div()
            .id(`inspect-unclassified-${factory.id}`)
            .flex_none()
            .px(8)
            .py(2)
            .border(1)
            .border_color(opts.selected ? t.cyan : t.hairline)
            .text_size(11)
            .text_color(opts.selected ? t.cyan : t.textMuted)
            .cursor_pointer()
            .hover((s) => s.border_color(t.borderStrong).text_color(t.text))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              opts.handlers.onSelectUnclassified(factory.id, cx);
            })
            .child('Inspect tray'),
        ),
    )
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .gap(6)
        .children(
          shown.map((card) => {
            const inFamily = opts.familyCardIds?.has(card.id) ?? false;
            return issueGlyphChip(t, card, {
              highlighted: inFamily,
              dimmed: opts.familyCardIds !== null && !inFamily,
              selected: opts.selectedCardId === card.id,
              ambiguousNumbers: opts.ambiguousNumbers,
              onClick: (cx) => opts.handlers.onSelectIssue(factory.id, card.id, null, cx),
            });
          }),
        )
        .when(remainder > 0, (el) =>
          el.child(
            div()
              .id(`unclassified-more-${factory.id}`)
              .px(5)
              .h(20)
              .flex()
              .items_center()
              .bg(t.panelDenseBg)
              .border(1)
              .border_color(t.hairline)
              .text_size(11)
              .text_color(t.link)
              .cursor_pointer()
              .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                opts.handlers.onSelectUnclassified(factory.id, cx);
              })
              .child(`+${remainder}`),
          ),
        ),
    );
}
