import type { InputState, ScrollHandle, VirtualListScrollHandle } from 'gpui-base';
import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import type { ActionAvailability, BodyActionSet } from '../../model/actions.ts';
import { ICONS } from '../../model/assets.ts';
import type { StationExitStepKind } from '../../model/factory/layout.ts';
import type { FamilySummary } from '../../model/family.ts';
import type { EventsModePresentation } from '../../model/mode.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget, SimianSpaceSnapshot } from '../../model/types.ts';
import { separator } from '../../ui/separator.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { CONTROL, ICON_SIZE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import { INSPECTOR_BODY_PAD, INSPECTOR_BORDER_L, INSPECTOR_W } from '../shell/layout.ts';

export const MAX_INSPECTOR_ROWS = 16;

interface InspectorHandlers {
  onCloseInspector: (cx: Context) => void;
  onZoomMachine: (machineId: string, cx: Context) => void;
  onZoomSystem: (systemId: string, cx: Context) => void;
  onZoomPlanet: (bodyId: string, cx: Context) => void;
  onSelectPlanet: (bodyId: string, cx: Context) => void;
  onSelectExchange: (exchangeId: string, cx: Context) => void;
  onSelectWorkstation: (workstationId: string, cx: Context) => void;
  onSelectIssue: (
    factoryId: string,
    cardId: string,
    fromStationId: string | null,
    cx: Context,
    sourceScrollIndex?: number | null,
  ) => void;
  onFollowStationExit: (factoryId: string, stationId: string, cx: Context) => void;
  onStepStationExits: (
    direction: -1 | 1,
    step: StationExitStepKind,
    visibleCount: number,
    totalExits: number,
    cx: Context,
  ) => void;
  onBackToStation: (
    factoryId: string,
    stationId: string,
    anchorCardId: string,
    cx: Context,
  ) => void;
  onJumpToIssue: (factoryId: string, cardKey: string, cx: Context) => void;
  onShowFamily: (familyKey: string, cx: Context) => void;
  onPeekAgent: (body: Body, cx: Context) => void;
  onAssistAgent: (body: Body, cx: Context) => void;
  onFocusAgent: (body: Body, cx: Context) => void;
  onTogglePinAgent: (body: Body, cx: Context) => void;
  onOpenExternalUrl: (url: string, cx: Context) => void;
  onToggleExpandedList: (key: string, cx: Context) => void;
}

export interface InspectorProps {
  t: UiTokens;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  selection: SelectionTarget;
  bodyActionsFor: (body: Body) => BodyActionSet;
  attentionAssistFor: (bodyPresent: boolean) => ActionAvailability;
  externalUrlActionFor: (url: string | null) => ActionAvailability;
  eventsPresentation: EventsModePresentation;
  /** When true on a planet inspector, hides the redundant Zoom button. */
  isZoomed?: boolean;
  nowMs: number;
  canvasHeight: number;
  expandedLists: ReadonlySet<string>;
  laneFilter: string;
  laneSearchInput: InputState;
  stationExitStart?: number;
  inspectorScrollHandle?: ScrollHandle | null;
  laneScrollHandle?: VirtualListScrollHandle | null;
  familyKey: string | null;
  family: FamilySummary | null;
  handlers: InspectorHandlers;
}

interface InspectorLayoutZones {
  t: UiTokens;
  headerZone: NativeElement;
  bodyZones: NativeElement[];
  footerZone: NativeElement | undefined;
  scrollHandle: ScrollHandle | null;
  bodyGap: number;
}

export function inspectorHeader(
  props: InspectorProps,
  title: string | NativeElement,
  subtitle: string | NativeElement,
): NativeElement {
  const { t, handlers } = props;
  const titleZone =
    typeof title === 'string'
      ? div().text_size(TEXT_SIZE.title).font_semibold().text_color(t.text).truncate().child(title)
      : title;
  const subtitleZone =
    typeof subtitle === 'string'
      ? div().text_size(TEXT_SIZE.body).text_color(t.textDim).truncate().child(subtitle)
      : subtitle;

  return h_flex()
    .w_full()
    .h(CONTROL.headerH)
    .flex_none()
    .px(SPACE.s16)
    .items_center()
    .justify_between()
    .gap(SPACE.s10)
    .child(v_flex().flex_1().min_w(SPACE.s0).gap(SPACE.s3).child(titleZone).child(subtitleZone))
    .child(
      h_flex()
        .id('inspector-close')
        .w(CONTROL.iconButtonSize)
        .h(CONTROL.iconButtonSize)
        .items_center()
        .justify_center()
        .cursor_pointer()
        .tooltip('Close inspector (Esc)')
        .hover((s) => s.bg(t.hoverBg))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onCloseInspector(cx);
        })
        .child(svg(ICONS.close).size(ICON_SIZE.md).flex_none().text_color(t.textMuted)),
    );
}

export function inspectorFrame(
  props: InspectorProps,
  title: string | NativeElement,
  subtitle: string | NativeElement,
  bodyZones: NativeElement[],
  footerZone?: NativeElement,
  options?: { bodyGap?: number },
): NativeElement {
  return inspectorShellLayout({
    t: props.t,
    headerZone: inspectorHeader(props, title, subtitle),
    bodyZones,
    footerZone,
    scrollHandle: props.inspectorScrollHandle ?? null,
    bodyGap: options?.bodyGap ?? SPACE.s14,
  });
}

function inspectorShellLayout(zones: InspectorLayoutZones): NativeElement {
  const { t, headerZone, bodyZones, footerZone, scrollHandle, bodyGap } = zones;
  return v_flex()
    .w(INSPECTOR_W)
    .h_full()
    .flex_none()
    .bg(t.panelDenseBg)
    .border_l(INSPECTOR_BORDER_L)
    .border_color(t.hairline)
    .child(headerZone)
    .child(separator(t))
    .child(
      v_flex()
        .id('inspector-body-scroll')
        .w_full()
        .flex_1()
        .min_h(SPACE.s0)
        .overflow_y_scrollbar()
        .when(scrollHandle !== null, (el) => (scrollHandle ? el.track_scroll(scrollHandle) : el))
        .p(INSPECTOR_BODY_PAD)
        .gap(bodyGap)
        .children(bodyZones),
    )
    .when(footerZone !== undefined, (el) =>
      el.child(separator(t)).child(
        div()
          .w_full()
          .p(SPACE.s12)
          .bg(t.panelBg)
          .child(footerZone ?? div()),
      ),
    );
}
