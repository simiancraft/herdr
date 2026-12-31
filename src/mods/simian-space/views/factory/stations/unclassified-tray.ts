/**
 * Unclassified tray for board items that do not match any station on the board.
 * Uses lilac discrepancy tokens (`t.discrepancy`) and never attention amber (`t.blocked`).
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { issueGlyphChip } from '../../../marks/issue-chip.ts';
import { ICONS } from '../../../model/assets.ts';
import { unmatchedReason } from '../../../model/format/card.ts';
import { sampleWithPriority } from '../../../model/select/sample.ts';
import type { Card, Factory } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { card } from '../../../ui/card.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { FactoryViewHandlers } from '../types.ts';

const UNCLASSIFIED_CHIP_LIMIT = 16;

export interface UnclassifiedTrayOptions {
  selected: boolean;
  selectedCardId: string | null;
  familyCardIds: ReadonlySet<string> | null;
  ambiguousNumbers?: ReadonlySet<number> | undefined;
  handlers: FactoryViewHandlers;
}

/** Renders the clickable unclassified discrepancy tray below the factory diagram via `card`. */
export function renderUnclassifiedTray(
  t: UiTokens,
  factory: Factory,
  unclassifiedCards: readonly Card[],
  opts: UnclassifiedTrayOptions,
): NativeElement {
  const { shown, remainder } = sampleWithPriority(
    unclassifiedCards,
    UNCLASSIFIED_CHIP_LIMIT,
    (cardItem) => opts.familyCardIds?.has(cardItem.id) ?? false,
    {
      isSelected: (cardItem) => opts.selectedCardId !== null && cardItem.id === opts.selectedCardId,
    },
  );

  return card(t, {
    id: `station-unclassified-${factory.id}`,
    surface: 'tray',
    tone: 'violet',
    padding: 'compact',
    gap: 'compact',
    selected: opts.selected,
    headerZone: renderTrayHeader(t, factory.id, unclassifiedCards, opts),
    contentZone: renderTrayChips(t, factory.id, shown, remainder, opts),
    onClick: (cx) => opts.handlers.onSelectUnclassified(factory.id, cx),
  });
}

function renderTrayHeader(
  t: UiTokens,
  factoryId: string,
  cards: readonly Card[],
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
        .flex_1()
        .min_w(SPACE.s0)
        .whitespace_normal()
        .child(unmatchedReason(cards)),
    )
    .child(
      button(t, {
        variant: 'compact',
        id: `inspect-unclassified-${factoryId}`,
        icon: ICONS.info,
        label: 'Inspect',
        tooltip: 'Inspect tray',
        tone: 'ghost',
        size: 'xs',
        selected: opts.selected,
        onClick: (cx) => opts.handlers.onSelectUnclassified(factoryId, cx),
      }),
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
      shown.map((cardItem) => {
        const inFamily = opts.familyCardIds?.has(cardItem.id) ?? false;
        return issueGlyphChip(t, cardItem, {
          highlighted: inFamily,
          dimmed: opts.familyCardIds !== null && !inFamily,
          selected: opts.selectedCardId === cardItem.id,
          ambiguousNumbers: opts.ambiguousNumbers,
          onClick: (cx) => opts.handlers.onSelectIssue(factoryId, cardItem.id, null, cx),
        });
      }),
    )
    .when(remainder > 0, (el) =>
      el.child(
        button(t, {
          variant: 'chip',
          id: `unclassified-more-${factoryId}`,
          label: `+${remainder}`,
          tone: 'dense',
          size: 'pill',
          onClick: (cx) => opts.handlers.onSelectUnclassified(factoryId, cx),
        }),
      ),
    );
}
