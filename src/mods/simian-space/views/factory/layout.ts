import type { InputState, ScrollHandle } from 'gpui-base';
import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { BoardConfigLayoutBudget } from '../../model/factory/layout.ts';
import type { FactoryLoadState } from '../../model/factory/load.ts';
import type { FamilySummary } from '../../model/family.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { FactoryColumn, SelectionTarget } from '../../model/types.ts';
import { hairlineH } from '../../ui/separator.ts';
import type { UiTokens } from '../../ui/tokens.ts';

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

interface FactoryWorkspaceZones {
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

/** Named-zone layout for the routed factory production flow view. */
export function factoryWorkspaceLayout(zones: FactoryWorkspaceZones): NativeElement {
  const root = v_flex()
    .id('factory-canvas-scroll')
    .w_full()
    .flex_1()
    .min_h(0)
    .overflow_y_scrollbar()
    .px(20)
    .py(16)
    .gap(12);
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

interface BoardConfigCardZones {
  t: UiTokens;
  budget: BoardConfigLayoutBudget;
  headerZone: NativeElement;
  bodyZone: NativeElement;
  footerZone: NativeElement;
}

/**
 * Bounded board-settings card: stays strictly between the top and bottom bars,
 * pins header and Save/Cancel footer, and scrolls its body inside a definite height.
 */
export function boardConfigCardLayout(zones: BoardConfigCardZones): NativeElement {
  const { t, budget, headerZone, bodyZone, footerZone } = zones;
  return v_flex()
    .size_full()
    .min_h(0)
    .items_center()
    .justify_center()
    .px(16)
    .py(budget.outerPadY)
    .child(
      v_flex()
        .id('factory-config-card')
        .w_full()
        .max_w(460)
        .h(budget.cardHeight)
        .flex_none()
        .bg(t.panelDenseBg)
        .border(1)
        .border_color(t.hairline)
        .child(
          h_flex()
            .w_full()
            .h(budget.headerHeight)
            .flex_none()
            .px(16)
            .items_center()
            .child(headerZone),
        )
        .child(hairlineH(t))
        .when(budget.bodyHeight > 0, (el) =>
          el.child(
            v_flex()
              .id('factory-config-body-scroll')
              .w_full()
              .h(budget.bodyHeight)
              .flex_none()
              .overflow_y_scrollbar()
              .px(16)
              .py(12)
              .child(bodyZone),
          ),
        )
        .child(hairlineH(t))
        .child(
          h_flex()
            .w_full()
            .h(budget.footerHeight)
            .flex_none()
            .px(16)
            .items_center()
            .gap(8)
            .child(footerZone),
        ),
    );
}

/** Centered, height-bounded message layout for loading, failed, or empty factory states. */
export function factoryStateCardLayout(
  t: UiTokens,
  content: NativeElement,
  canvasHeight: number,
): NativeElement {
  const padY = canvasHeight < 360 ? 12 : 24;
  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .overflow_y_scrollbar()
    .items_center()
    .when(canvasHeight >= 400, (el) => el.justify_center())
    .px(16)
    .py(padY)
    .child(
      h_flex()
        .w_full()
        .max_w(460)
        .flex_none()
        .bg(t.panelDenseBg)
        .border(1)
        .border_color(t.hairline)
        .p(20)
        .child(div().w_full().min_w(0).child(content)),
    );
}
