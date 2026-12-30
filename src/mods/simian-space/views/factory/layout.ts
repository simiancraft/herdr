/**
 * Pure named-zone layouts for the Factory screen.
 * Layout functions arrange pre-built zones and geometry numbers only, with zero domain values.
 */

import type { ScrollHandle } from 'gpui-base';
import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { panel } from '../../ui/panel.ts';
import { scrollArea } from '../../ui/scroll-area.ts';
import { separator } from '../../ui/separator.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { SPACE } from '../../ui/tokens.ts';

const FACTORY_CARD_MAX_W = 460;
const STATE_CARD_COMPACT_H = 360;
const STATE_CARD_CENTER_H = 400;

interface BoardConfigCardBudget {
  readonly headerHeight: number;
  readonly bodyHeight: number;
  readonly footerHeight: number;
  readonly outerPadY: number;
  readonly cardHeight: number;
}

export interface FactoryWorkspaceZones {
  scrollHandle?: ScrollHandle | null | undefined;
  pauseBannerZone: NativeElement | null;
  statusBannerZone: NativeElement | null;
  cacheNoticeZone: NativeElement | null;
  headerZone: NativeElement;
  familyBannerZone: NativeElement | null;
  branchTabsZone: NativeElement | null;
  diagramZone: NativeElement;
  unclassifiedZone: NativeElement | null;
  legendZone: NativeElement;
}

export interface BoardConfigCardZones {
  t: UiTokens;
  budget: BoardConfigCardBudget;
  headerZone: NativeElement;
  bodyZone: NativeElement;
  footerZone: NativeElement;
}

export interface FactoryStateCardZones {
  t: UiTokens;
  contentZone: NativeElement;
  canvasHeight: number;
}

/** Named-zone layout for the routed factory production flow view. */
export function factoryWorkspaceLayout(zones: FactoryWorkspaceZones): NativeElement {
  const itemZones = [
    zones.pauseBannerZone,
    zones.statusBannerZone,
    zones.cacheNoticeZone,
    zones.headerZone,
    zones.familyBannerZone,
    zones.branchTabsZone,
    zones.diagramZone,
    zones.unclassifiedZone,
    zones.legendZone,
  ].filter((zone): zone is NativeElement => zone !== null);

  return scrollArea({
    id: 'factory-canvas-scroll',
    fill: true,
    handle: zones.scrollHandle,
    padding: { x: SPACE.s20, y: SPACE.s16 },
    gap: SPACE.s12,
    itemZones,
  });
}

/**
 * Bounded board-settings card: stays strictly between the top and bottom bars,
 * pins header and Save/Cancel footer, and scrolls its body inside a definite height.
 */
export function boardConfigCardLayout(zones: BoardConfigCardZones): NativeElement {
  const { t, budget, headerZone, bodyZone, footerZone } = zones;
  const cardItems: NativeElement[] = [
    h_flex()
      .w_full()
      .h(budget.headerHeight)
      .flex_none()
      .px(SPACE.s16)
      .items_center()
      .child(headerZone),
    separator(t),
  ];

  if (budget.bodyHeight > 0) {
    cardItems.push(
      scrollArea({
        id: 'factory-config-body-scroll',
        height: budget.bodyHeight,
        padding: { x: SPACE.s16, y: SPACE.s12 },
        contentZone: bodyZone,
      }),
    );
  }

  cardItems.push(
    separator(t),
    h_flex()
      .w_full()
      .h(budget.footerHeight)
      .flex_none()
      .px(SPACE.s16)
      .items_center()
      .gap(SPACE.s8)
      .child(footerZone),
  );

  return v_flex()
    .size_full()
    .min_h(SPACE.s0)
    .items_center()
    .justify_center()
    .px(SPACE.s16)
    .py(budget.outerPadY)
    .child(
      panel(t, {
        id: 'factory-config-card',
        surface: 'dense',
        tone: 'neutral',
        padding: 'none',
        gap: 'none',
        maxWidth: FACTORY_CARD_MAX_W,
        height: budget.cardHeight,
        flexNone: true,
        itemZones: cardItems,
      }),
    );
}

/** Centered, height-bounded message layout for loading, failed, or empty factory states. */
export function factoryStateCardLayout(zones: FactoryStateCardZones): NativeElement {
  const { t, contentZone, canvasHeight } = zones;
  const padY = canvasHeight < STATE_CARD_COMPACT_H ? SPACE.s12 : SPACE.s24;
  return scrollArea({
    fill: true,
    align: 'center',
    justify: canvasHeight >= STATE_CARD_CENTER_H ? 'center' : 'start',
    padding: { x: SPACE.s16, y: padY },
    contentZone: panel(t, {
      direction: 'row',
      surface: 'dense',
      tone: 'neutral',
      padding: 'xl',
      gap: 'none',
      maxWidth: FACTORY_CARD_MAX_W,
      flexNone: true,
      contentZone: div().w_full().min_w(SPACE.s0).child(contentZone),
    }),
  });
}
