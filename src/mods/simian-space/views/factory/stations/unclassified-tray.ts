/**
 * Unclassified tray for board items that do not match any station on the board.
 * Uses lilac discrepancy tokens (`t.discrepancy`) and never attention amber (`t.blocked`).
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { issueGlyphChip } from '../../../marks/issue-chip.ts';
import { formatUnclassifiedTrayHeading } from '../../../model/format/card.ts';
import { sampleWithPriority } from '../../../model/select/sample.ts';
import type { Card, Factory } from '../../../model/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { CONTROL, RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { FactoryViewHandlers } from '../layout.ts';

const UNCLASSIFIED_CHIP_LIMIT = 16;

export interface UnclassifiedTrayOptions {
  selected: boolean;
  selectedCardId: string | null;
  familyCardIds: ReadonlySet<string> | null;
  ambiguousNumbers?: ReadonlySet<number> | undefined;
  handlers: FactoryViewHandlers;
}

/** Renders the clickable unclassified discrepancy tray below the factory diagram. */
export function renderUnclassifiedTray(
  t: UiTokens,
  factory: Factory,
  unclassifiedCards: readonly Card[],
  opts: UnclassifiedTrayOptions,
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
    .border(opts.selected ? RULE.strong : RULE.hairline)
    .border_color(opts.selected ? t.cyan : t.discrepancy)
    .p(SPACE.s10)
    .gap(SPACE.s8)
    .cursor_pointer()
    .hover((s) => s.bg(t.panelDenseBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      opts.handlers.onSelectUnclassified(factory.id, cx);
    })
    .child(renderTrayHeader(t, factory.id, unclassifiedCards.length, opts))
    .child(renderTrayChips(t, factory.id, shown, remainder, opts));
}

function renderTrayHeader(
  t: UiTokens,
  factoryId: string,
  count: number,
  opts: UnclassifiedTrayOptions,
): NativeElement {
  return h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(SPACE.s8)
    .child(
      div()
        .text_size(TEXT_SIZE.body)
        .font_semibold()
        .text_color(t.discrepancy)
        .child(formatUnclassifiedTrayHeading(count)),
    )
    .child(
      div()
        .id(`inspect-unclassified-${factoryId}`)
        .flex_none()
        .px(SPACE.s8)
        .py(SPACE.s2)
        .border(RULE.hairline)
        .border_color(opts.selected ? t.cyan : t.hairline)
        .text_size(TEXT_SIZE.caption)
        .text_color(opts.selected ? t.cyan : t.textMuted)
        .cursor_pointer()
        .hover((s) => s.border_color(t.borderStrong).text_color(t.text))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          opts.handlers.onSelectUnclassified(factoryId, cx);
        })
        .child('Inspect tray'),
    );
}

function renderTrayChips(
  t: UiTokens,
  factoryId: string,
  shown: readonly Card[],
  remainder: number,
  opts: UnclassifiedTrayOptions,
): NativeElement {
  return h_flex()
    .w_full()
    .flex_wrap()
    .gap(SPACE.s6)
    .children(
      shown.map((card) => {
        const inFamily = opts.familyCardIds?.has(card.id) ?? false;
        return issueGlyphChip(t, card, {
          highlighted: inFamily,
          dimmed: opts.familyCardIds !== null && !inFamily,
          selected: opts.selectedCardId === card.id,
          ambiguousNumbers: opts.ambiguousNumbers,
          onClick: (cx) => opts.handlers.onSelectIssue(factoryId, card.id, null, cx),
        });
      }),
    )
    .when(remainder > 0, (el) =>
      el.child(
        div()
          .id(`unclassified-more-${factoryId}`)
          .px(SPACE.s5)
          .h(CONTROL.chipH)
          .flex()
          .items_center()
          .bg(t.panelDenseBg)
          .border(RULE.hairline)
          .border_color(t.hairline)
          .text_size(TEXT_SIZE.caption)
          .text_color(t.link)
          .cursor_pointer()
          .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            opts.handlers.onSelectUnclassified(factoryId, cx);
          })
          .child(`+${remainder}`),
      ),
    );
}
