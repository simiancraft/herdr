/**
 * Named-zone layouts and shared view contracts for the Factory screen.
 * Layout functions arrange pre-built zones and geometry numbers only, with zero domain values.
 */

import type { InputState, ScrollHandle } from 'gpui-base';
import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { BoardConfigLayoutBudget } from '../../model/factory/layout.ts';
import type { FactoryLoadState } from '../../model/factory/load.ts';
import type { FamilySummary } from '../../model/family.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { FactoryColumn, SelectionTarget } from '../../model/types.ts';
import { separator } from '../../ui/separator.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { RULE, SPACE } from '../../ui/tokens.ts';

const FACTORY_CARD_MAX_W = 460;
const STATE_CARD_COMPACT_H = 360;
const STATE_CARD_CENTER_H = 400;

export interface FactoryConfigControls {
  configuredUrl: string | null;
  configuredMachine: string | null;
  editing: boolean;
  canCancel: boolean;
  urlDraft: string;
  urlInput: InputState;
  machineDraft: string | null;
  availableMachines: readonly string[];
  savingOrLoading: boolean;
}

export interface FactoryViewHandlers {
  onSelectStation: (factoryId: string, stationId: string, cx: Context) => void;
  onSelectUnclassified: (factoryId: string, cx: Context) => void;
  onSelectIssue: (
    factoryId: string,
    cardId: string,
    fromStationId: string | null,
    cx: Context,
  ) => void;
  onTogglePhase: (phaseId: string, cx: Context) => void;
  onFocusPhase: (phaseId: string, cx: Context) => void;
  onSelectBranch: (branch: FactoryColumn, cx: Context) => void;
  onClearFamily: (cx: Context) => void;
  onRefreshBoard: (cx: Context) => void;
  onOpenBoardConfig: (cx: Context) => void;
  onSelectConfigMachine: (machine: string | null, cx: Context) => void;
  onSaveBoardConfig: (cx: Context) => void;
  onCancelBoardConfig: (cx: Context) => void;
}

export interface FactoryViewProps {
  t: UiTokens;
  loadState: FactoryLoadState;
  configNotice?: string | null | undefined;
  cacheNotice?: string | null | undefined;
  boardConfigControls: FactoryConfigControls | null;
  index: SnapshotIndex;
  selection: SelectionTarget;
  collapsedPhases: ReadonlySet<string>;
  focusedPhaseId: string | null;
  narrowBranch: FactoryColumn;
  family: FamilySummary | null;
  canvasWidth: number;
  canvasHeight: number;
  scrollHandle?: ScrollHandle | null | undefined;
  nowMs: number;
  handlers: FactoryViewHandlers;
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
  budget: BoardConfigLayoutBudget;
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
  const root = v_flex()
    .id('factory-canvas-scroll')
    .w_full()
    .flex_1()
    .min_h(SPACE.s0)
    .overflow_y_scrollbar()
    .px(SPACE.s20)
    .py(SPACE.s16)
    .gap(SPACE.s12);
  if (zones.scrollHandle) {
    root.track_scroll(zones.scrollHandle);
  }
  return root
    .when(zones.pauseBannerZone !== null, (el) =>
      zones.pauseBannerZone ? el.child(zones.pauseBannerZone) : el,
    )
    .when(zones.statusBannerZone !== null, (el) =>
      zones.statusBannerZone ? el.child(zones.statusBannerZone) : el,
    )
    .when(zones.cacheNoticeZone !== null, (el) =>
      zones.cacheNoticeZone ? el.child(zones.cacheNoticeZone) : el,
    )
    .child(zones.headerZone)
    .when(zones.familyBannerZone !== null, (el) =>
      zones.familyBannerZone ? el.child(zones.familyBannerZone) : el,
    )
    .when(zones.branchTabsZone !== null, (el) =>
      zones.branchTabsZone ? el.child(zones.branchTabsZone) : el,
    )
    .child(zones.diagramZone)
    .when(zones.unclassifiedZone !== null, (el) =>
      zones.unclassifiedZone ? el.child(zones.unclassifiedZone) : el,
    )
    .child(zones.legendZone);
}

/**
 * Bounded board-settings card: stays strictly between the top and bottom bars,
 * pins header and Save/Cancel footer, and scrolls its body inside a definite height.
 */
export function boardConfigCardLayout(zones: BoardConfigCardZones): NativeElement {
  const { t, budget, headerZone, bodyZone, footerZone } = zones;
  return v_flex()
    .size_full()
    .min_h(SPACE.s0)
    .items_center()
    .justify_center()
    .px(SPACE.s16)
    .py(budget.outerPadY)
    .child(
      v_flex()
        .id('factory-config-card')
        .w_full()
        .max_w(FACTORY_CARD_MAX_W)
        .h(budget.cardHeight)
        .flex_none()
        .bg(t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .child(
          h_flex()
            .w_full()
            .h(budget.headerHeight)
            .flex_none()
            .px(SPACE.s16)
            .items_center()
            .child(headerZone),
        )
        .child(separator(t))
        .when(budget.bodyHeight > 0, (el) =>
          el.child(
            v_flex()
              .id('factory-config-body-scroll')
              .w_full()
              .h(budget.bodyHeight)
              .flex_none()
              .overflow_y_scrollbar()
              .px(SPACE.s16)
              .py(SPACE.s12)
              .child(bodyZone),
          ),
        )
        .child(separator(t))
        .child(
          h_flex()
            .w_full()
            .h(budget.footerHeight)
            .flex_none()
            .px(SPACE.s16)
            .items_center()
            .gap(SPACE.s8)
            .child(footerZone),
        ),
    );
}

/** Centered, height-bounded message layout for loading, failed, or empty factory states. */
export function factoryStateCardLayout(zones: FactoryStateCardZones): NativeElement {
  const { t, contentZone, canvasHeight } = zones;
  const padY = canvasHeight < STATE_CARD_COMPACT_H ? SPACE.s12 : SPACE.s24;
  return v_flex()
    .w_full()
    .flex_1()
    .min_h(SPACE.s0)
    .overflow_y_scrollbar()
    .items_center()
    .when(canvasHeight >= STATE_CARD_CENTER_H, (el) => el.justify_center())
    .px(SPACE.s16)
    .py(padY)
    .child(
      h_flex()
        .w_full()
        .max_w(FACTORY_CARD_MAX_W)
        .flex_none()
        .bg(t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(t.hairline)
        .p(SPACE.s20)
        .child(div().w_full().min_w(SPACE.s0).child(contentZone)),
    );
}
