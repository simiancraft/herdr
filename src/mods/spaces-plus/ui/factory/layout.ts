import type { InputState } from 'gpui-base';
import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { FactoryLoadState } from '../../model/factory.ts';
import type { SnapshotIndex } from '../../model/select.ts';
import type { FactoryColumn, SelectionTarget } from '../../model/types.ts';
import type { UiTokens } from '../theme.ts';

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
  boardConfigControls: FactoryConfigControls | null;
  index: SnapshotIndex;
  selection: SelectionTarget;
  collapsedPhases: ReadonlySet<string>;
  focusedPhaseId: string | null;
  narrowBranch: FactoryColumn;
  familyEpicNumber: number | null;
  canvasWidth: number;
  nowMs: number;
  handlers: FactoryViewHandlers;
}

interface FactoryWorkspaceZones {
  pauseBannerZone: NativeElement | null;
  statusBannerZone: NativeElement | null;
  headerZone: NativeElement;
  familyBannerZone: NativeElement | null;
  branchTabsZone: NativeElement | null;
  diagramZone: NativeElement;
  unclassifiedZone: NativeElement | null;
  legendZone: NativeElement;
}

/** Named-zone layout for the routed factory production flow view. */
export function factoryWorkspaceLayout(zones: FactoryWorkspaceZones): NativeElement {
  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .overflow_y_scrollbar()
    .px(20)
    .py(16)
    .gap(12)
    .when(zones.pauseBannerZone !== null, (el) =>
      zones.pauseBannerZone ? el.child(zones.pauseBannerZone) : el,
    )
    .when(zones.statusBannerZone !== null, (el) =>
      zones.statusBannerZone ? el.child(zones.statusBannerZone) : el,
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

/** Centered message layout for never-loaded, initial loading, failed, or empty factory states. */
export function factoryStateCardLayout(t: UiTokens, content: NativeElement): NativeElement {
  return v_flex()
    .size_full()
    .items_center()
    .justify_center()
    .p(24)
    .child(
      h_flex()
        .w_full()
        .max_w(460)
        .bg(t.panelDenseBg)
        .border(1)
        .border_color(t.hairline)
        .p(20)
        .child(div().w_full().min_w(0).child(content)),
    );
}
