import type { InputState, ScrollHandle, VirtualListScrollHandle } from 'gpui-base';
import { h_flex, Input, Scrollbar, v_flex, v_virtual_list } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../model/assets.ts';
import { computeStationQueueHeight, filterLane } from '../model/factory.ts';
import { computeFamily } from '../model/family.ts';
import {
  bodyLabel,
  formatAgeAgo,
  formatAgeLabel,
  formatCardNumber,
  formatClock,
  formatConnection,
  formatLocation,
  formatModel,
  formatPresenceNote,
  formatRoleHeading,
} from '../model/format.ts';
import type { FactoryIndex, SnapshotIndex } from '../model/select.ts';
import { resolveSelection, sampleBodiesWithCap, sampleWithPriority } from '../model/select.ts';
import type {
  AttentionItem,
  Body,
  Card,
  ExchangeItem,
  Factory,
  Machine,
  SelectionTarget,
  SpacesPlusSnapshot,
  Station,
  System,
  TimelineEvent,
  WorkstationItem,
} from '../model/types.ts';
import { INSPECTOR_W } from './layout.ts';
import {
  EVENT_KIND_META,
  ISSUE_GLYPH_META,
  KIND_SOURCE_LABEL,
  TRACKER_STATE_LABEL,
} from './meta.ts';
import { blockedKindBadge, contextMeter, statusBadge } from './parts/badge.ts';
import { actionButton } from './parts/button.ts';
import { hairlineH, kvRow, reportedMessage, sectionEyebrow } from './parts/chrome.ts';
import type { UiTokens } from './theme.ts';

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
  ) => void;
  onSelectStation: (factoryId: string, stationId: string, cx: Context) => void;
  onBackToStation: (
    factoryId: string,
    stationId: string,
    anchorCardId: string,
    cx: Context,
  ) => void;
  onJumpToIssue: (factoryId: string, cardNumber: number, cx: Context) => void;
  onShowFamily: (epicNumber: number, cx: Context) => void;
  onPeekAgent: (body: Body, cx: Context) => void;
  onAssistAgent: (body: Body, cx: Context) => void;
  onFocusAgent: (body: Body, cx: Context) => void;
  onTogglePinAgent: (body: Body, cx: Context) => void;
  onOpenExternalUrl: (url: string, cx: Context) => void;
  onToggleExpandedList: (key: string, cx: Context) => void;
}

const MAX_ATTENTION_ITEMS = 12;
const MAX_INSPECTOR_ROWS = 16;
const LANE_ROW_COMPACT_H = 48;
const LANE_ROW_DETAIL_H = 66;

export interface InspectorProps {
  t: UiTokens;
  snapshot: SpacesPlusSnapshot;
  index: SnapshotIndex;
  selection: SelectionTarget;
  isReplay: boolean;
  /** When true on a planet inspector, hides the redundant Zoom button. */
  isZoomed?: boolean;
  nowMs: number;
  canvasHeight: number;
  expandedLists: ReadonlySet<string>;
  laneFilter: string;
  laneSearchInput: InputState;
  inspectorScrollHandle?: ScrollHandle | null;
  laneScrollHandle?: VirtualListScrollHandle | null;
  familyEpicNumber: number | null;
  handlers: InspectorHandlers;
}

export function renderInspector(props: InspectorProps): NativeElement | null {
  const { t, selection, snapshot, index } = props;
  const resolved = resolveSelection(selection, snapshot, index);

  switch (resolved.kind) {
    case 'none':
      return null;
    case 'gone':
      return inspectorFrame(props, `${resolved.what} unavailable`, 'No longer present', [
        div()
          .text_size(13.5)
          .text_color(t.textMuted)
          .child(
            `This ${resolved.what.toLowerCase()} is no longer present in the current snapshot.`,
          ),
      ]);
    case 'machine':
      return renderMachineInspector(props, resolved.machine);
    case 'system':
      return renderSystemInspector(props, resolved.system);
    case 'body':
      return renderPlanetInspector(props, resolved.body);
    case 'exchange':
      return renderExchangeInspector(props, resolved.exchange);
    case 'workstation':
      return renderWorkstationInspector(props, resolved.workstation);
    case 'station':
      return renderStationInspector(
        props,
        resolved.factory,
        resolved.factoryIndex,
        resolved.station,
        resolved.cards,
        resolved.unclassified,
      );
    case 'unclassified':
      return renderStationInspector(
        props,
        resolved.factory,
        resolved.factoryIndex,
        null,
        resolved.cards,
        true,
      );
    case 'card':
      return renderIssueInspector(
        props,
        resolved.factory,
        resolved.factoryIndex,
        resolved.card,
        resolved.fromStation,
      );
    case 'attention':
      return renderNeedsYouInspector(props, resolved.items);
    case 'event':
      return renderEventInspector(props, resolved.event);
  }
}

function inspectorHeader(props: InspectorProps, title: string, subtitle: string): NativeElement {
  const { t, handlers } = props;
  return h_flex()
    .w_full()
    .h(64)
    .flex_none()
    .px(16)
    .items_center()
    .justify_between()
    .gap(10)
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .gap(3)
        .child(div().text_size(17).font_semibold().text_color(t.text).truncate().child(title))
        .child(div().text_size(12).text_color(t.textDim).truncate().child(subtitle)),
    )
    .child(
      h_flex()
        .id('inspector-close')
        .w(28)
        .h(28)
        .items_center()
        .justify_center()
        .cursor_pointer()
        .tooltip('Close inspector (Esc)')
        .hover((s) => s.bg(t.hoverBg))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onCloseInspector(cx);
        })
        .child(svg(ICONS.close).size(15).flex_none().text_color(t.textMuted)),
    );
}

function inspectorFrame(
  props: InspectorProps,
  title: string,
  subtitle: string,
  body: NativeElement[],
  footer?: NativeElement,
): NativeElement {
  const { t } = props;
  const scrollHandle = props.inspectorScrollHandle ?? null;
  return v_flex()
    .w(INSPECTOR_W)
    .h_full()
    .flex_none()
    .bg(t.panelDenseBg)
    .border_l(1)
    .border_color(t.hairline)
    .child(inspectorHeader(props, title, subtitle))
    .child(hairlineH(t))
    .child(
      v_flex()
        .id('inspector-body-scroll')
        .w_full()
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .when(scrollHandle !== null, (el) => (scrollHandle ? el.track_scroll(scrollHandle) : el))
        .p(16)
        .gap(14)
        .children(body),
    )
    .when(footer !== undefined, (el) =>
      el.child(hairlineH(t)).child(
        div()
          .w_full()
          .p(12)
          .bg(t.panelBg)
          .child(footer ?? div()),
      ),
    );
}

function renderPlanetInspector(props: InspectorProps, planet: Body): NativeElement {
  const { t, snapshot, index, isReplay, nowMs, handlers } = props;
  const isZoomed = props.isZoomed ?? false;

  const moons = index.moonsByParent.get(planet.id) ?? [];
  const parent = planet.parentId !== null ? (index.bodyById.get(planet.parentId) ?? null) : null;
  const ws =
    planet.workstationId !== null
      ? (index.workstationById.get(planet.workstationId) ?? null)
      : null;
  const recentExchanges = snapshot.exchanges.filter(
    (ex) => ex.fromId === planet.id || ex.toId === planet.id,
  );
  const isDemo = snapshot.mode === 'demo';
  const assistDisabled = isReplay || isDemo;
  const focusDisabled = isDemo || planet.paneId === null;
  const hasRelatedWork =
    parent !== null ||
    moons.length > 0 ||
    planet.processes.length > 0 ||
    (planet.cardNumber !== null && planet.factoryId !== null) ||
    ws !== null ||
    recentExchanges.length > 0;

  const lastActionAgo = formatAgeAgo(planet.lastActionAtMs, nowMs);
  const lastActionLabel =
    lastActionAgo !== null
      ? `Last action (${lastActionAgo}): ${planet.lastAction ?? ''}`
      : `Last action: ${planet.lastAction ?? ''}`;

  const body: NativeElement[] = [
    // Identity & Status (open flow, no heavy outer card box)
    v_flex()
      .gap(8)
      .child(
        h_flex()
          .w_full()
          .items_center()
          .justify_between()
          .child(
            statusBadge(t, planet.status, {
              ...(planet.sinceMs !== null
                ? { suffix: formatAgeLabel(planet.sinceMs, nowMs, planet.sinceSource) }
                : {}),
            }),
          )
          .when(!isZoomed, (el) =>
            el.child(
              h_flex()
                .id('insp-zoom-planet')
                .h(26)
                .px(9)
                .items_center()
                .border(1)
                .border_color(t.hairline)
                .text_size(12)
                .text_color(t.text)
                .cursor_pointer()
                .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong))
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  handlers.onZoomPlanet(planet.id, cx);
                })
                .child('Zoom'),
            ),
          ),
      )
      .child(
        v_flex()
          .gap(6)
          .pt(2)
          .child(kvRow(t, 'Software', planet.software ?? 'Unknown', planet.software === null))
          .child(kvRow(t, 'Model', formatModel(planet), planet.modelName === null))
          .child(
            kvRow(
              t,
              'Account',
              planet.account
                ? `${planet.account}${planet.accountInferred ? ' (inferred)' : ''}`
                : 'Unknown',
              planet.account === null,
            ),
          )
          .child(kvRow(t, 'Location', formatLocation(planet)))
          .when(planet.cwd !== null, (el) => el.child(kvRow(t, 'Directory', planet.cwd ?? ''))),
      ),
    hairlineH(t),
    // Now: blocked request callout first when blocked; currentTask distinct from terminal title
    v_flex()
      .gap(8)
      .child(sectionEyebrow(t, 'Now'))
      .when(planet.status === 'blocked', (el) =>
        el.child(
          v_flex()
            .p(10)
            .gap(6)
            .bg(t.blockedFill)
            .border_l(2)
            .border_color(t.blocked)
            .child(
              h_flex()
                .w_full()
                .items_center()
                .justify_between()
                .gap(8)
                .child(
                  h_flex()
                    .items_center()
                    .gap(6)
                    .child(svg(ICONS.attention).size(15).flex_none().text_color(t.blocked))
                    .child(
                      div()
                        .text_size(11.5)
                        .font_semibold()
                        .text_color(t.blocked)
                        .child('NEEDS YOU'),
                    ),
                )
                .when(planet.blockedKind !== null, (badgeEl) =>
                  badgeEl.child(blockedKindBadge(t, planet.blockedKind ?? 'question')),
                ),
            )
            .child(
              reportedMessage(t, planet.blockedRequest, 'No message reported', {
                mutedTone: 'muted',
              }),
            ),
        ),
      )
      .when(
        planet.status !== 'blocked' ||
          (planet.currentTask !== null && planet.currentTask !== planet.blockedRequest),
        (el) => el.child(reportedMessage(t, planet.currentTask, 'No status message reported')),
      )
      .when(planet.title !== null, (el) => el.child(kvRow(t, 'Title', planet.title ?? '')))
      .when(planet.lastAction !== null, (el) =>
        el.child(div().text_size(12).text_color(t.textMuted).child(lastActionLabel)),
      ),
    hairlineH(t),
    // Resources
    v_flex()
      .gap(8)
      .child(sectionEyebrow(t, 'Resources'))
      .child(contextMeter(t, planet.contextUsed, planet.contextCapacity, false))
      .child(kvRow(t, 'Token rate', planet.rateLabel ?? 'Unknown', planet.rateLabel === null))
      .child(
        kvRow(t, 'Model size', planet.modelSizeLabel ?? 'Unknown', planet.modelSizeLabel === null),
      ),
  ];

  const showAllMoons = props.expandedLists.has('insp-moons');
  const showAllProcesses = props.expandedLists.has('insp-processes');
  const selectedBodyId = props.selection.kind === 'body' ? props.selection.bodyId : null;
  const moonsSample = showAllMoons
    ? { shown: moons, remainder: 0 }
    : sampleBodiesWithCap(moons, MAX_INSPECTOR_ROWS, selectedBodyId);
  const visibleProcesses = showAllProcesses
    ? planet.processes
    : planet.processes.slice(0, MAX_INSPECTOR_ROWS);
  const hiddenProcesses = planet.processes.length - visibleProcesses.length;

  // Related work (parent, moons, non-agent processes, card link, workstation, exchanges)
  if (hasRelatedWork) {
    body.push(
      hairlineH(t),
      v_flex()
        .gap(8)
        .child(sectionEyebrow(t, 'Related Work'))
        .when(parent !== null, (el) =>
          el.child(
            h_flex()
              .id('insp-parent-link')
              .px(8)
              .py(7)
              .justify_between()
              .items_center()
              .bg(t.cardBg)
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                if (parent) handlers.onSelectPlanet(parent.id, cx);
              })
              .child(
                div()
                  .text_size(12.5)
                  .text_color(t.text)
                  .truncate()
                  .child(`Parent · ${parent?.label ?? ''}`),
              )
              .child(div().flex_none().text_size(12).text_color(t.textMuted).child('Inspect')),
          ),
        )
        .children(
          moonsSample.shown.map((m) =>
            h_flex()
              .id(`insp-moon-${m.id}`)
              .px(8)
              .py(7)
              .justify_between()
              .items_center()
              .bg(t.cardBg)
              .when(m.status === 'blocked', (mEl) => mEl.border_l(2).border_color(t.blocked))
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                handlers.onSelectPlanet(m.id, cx);
              })
              .child(div().text_size(12.5).font_medium().text_color(t.text).child(bodyLabel(m)))
              .child(statusBadge(t, m.status, { compact: true })),
          ),
        )
        .when(
          moonsSample.remainder > 0 || (showAllMoons && moons.length > MAX_INSPECTOR_ROWS),
          (el) =>
            el.child(
              actionButton(t, {
                id: 'insp-moons-toggle',
                label:
                  moonsSample.remainder > 0
                    ? `+${moonsSample.remainder} more · Show all ${moons.length} moons`
                    : `Show top ${MAX_INSPECTOR_ROWS} moons`,
                onClick: (cx) => handlers.onToggleExpandedList('insp-moons', cx),
              }),
            ),
        )
        .when(planet.processes.length > 0, (el) =>
          el.child(
            v_flex()
              .gap(5)
              .pt(2)
              .child(sectionEyebrow(t, 'Processes (Non-Agent)', String(planet.processes.length)))
              .children(
                visibleProcesses.map((proc) =>
                  v_flex()
                    .px(8)
                    .py(6)
                    .gap(2)
                    .bg(t.cardBg)
                    .child(
                      h_flex()
                        .w_full()
                        .justify_between()
                        .gap(8)
                        .child(
                          div()
                            .text_size(12.5)
                            .font_medium()
                            .text_color(t.text)
                            .truncate()
                            .child(proc.label),
                        )
                        .child(
                          div()
                            .flex_none()
                            .text_size(11.5)
                            .text_color(t.textDim)
                            .child(proc.address),
                        ),
                    )
                    .when(proc.cwd !== null && proc.cwd.length > 0, (cwdEl) =>
                      cwdEl.child(
                        div()
                          .text_size(11.5)
                          .text_color(t.textMuted)
                          .truncate()
                          .child(proc.cwd ?? ''),
                      ),
                    ),
                ),
              )
              .when(
                hiddenProcesses > 0 ||
                  (showAllProcesses && planet.processes.length > MAX_INSPECTOR_ROWS),
                (moreEl) =>
                  moreEl.child(
                    actionButton(t, {
                      id: 'insp-processes-toggle',
                      label:
                        hiddenProcesses > 0
                          ? `+${hiddenProcesses} more · Show all ${planet.processes.length}`
                          : `Show top ${MAX_INSPECTOR_ROWS} processes`,
                      onClick: (cx) => handlers.onToggleExpandedList('insp-processes', cx),
                    }),
                  ),
              ),
          ),
        )
        .when(planet.cardNumber !== null && planet.factoryId !== null, (el) =>
          el.child(
            h_flex()
              .id('insp-issue-link')
              .px(8)
              .py(7)
              .justify_between()
              .items_center()
              .bg(t.cardBg)
              .border_l(2)
              .border_color(t.link)
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                if (planet.factoryId && planet.cardNumber !== null) {
                  handlers.onJumpToIssue(planet.factoryId, planet.cardNumber, cx);
                }
              })
              .child(
                div()
                  .text_size(12.5)
                  .text_color(t.link)
                  .truncate()
                  .child(
                    `Factory ${formatCardNumber(planet.cardNumber)} · ${planet.cardTitle ?? ''}`,
                  ),
              )
              .child(div().flex_none().text_size(12).text_color(t.textMuted).child('Open')),
          ),
        )
        .when(ws !== null, (el) =>
          el.child(
            h_flex()
              .id('insp-ws-link')
              .px(8)
              .py(7)
              .justify_between()
              .items_center()
              .bg(t.cardBg)
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                if (ws) handlers.onSelectWorkstation(ws.id, cx);
              })
              .child(
                div()
                  .text_size(12.5)
                  .text_color(t.textMuted)
                  .truncate()
                  .child(`Worktree · ${ws?.branch ?? ws?.path ?? ''}`),
              )
              .child(div().flex_none().text_size(12).text_color(t.textMuted).child('Details')),
          ),
        )
        .children(
          recentExchanges.slice(0, 2).map((ex) => {
            const exAgo = formatAgeAgo(ex.atMs, nowMs);
            return v_flex()
              .id(`insp-ex-${ex.id}`)
              .px(8)
              .py(7)
              .gap(3)
              .bg(t.cardBg)
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                handlers.onSelectExchange(ex.id, cx);
              })
              .child(
                div()
                  .text_size(11.5)
                  .text_color(t.textDim)
                  .child(`${ex.fromLabel} -> ${ex.toLabel}${exAgo !== null ? ` · ${exAgo}` : ''}`),
              )
              .child(div().text_size(12.5).text_color(t.textMuted).truncate().child(ex.summary));
          }),
        ),
    );
  }

  // History
  if (planet.history.length > 0) {
    body.push(
      hairlineH(t),
      v_flex()
        .gap(8)
        .child(sectionEyebrow(t, 'History', String(planet.history.length)))
        .children(
          planet.history.map((h) =>
            v_flex()
              .gap(2)
              .py(3)
              .child(
                h_flex()
                  .justify_between()
                  .text_size(11)
                  .child(div().text_color(t.textDim).child(h.source))
                  .child(div().text_color(t.textDim).child(formatClock(h.atMs))),
              )
              .child(div().text_size(12.5).text_color(t.textMuted).child(h.summary)),
          ),
        ),
    );
  }

  // Fixed 4-slot action footer: Peek, Assist, Focus, Pin
  const footer = h_flex()
    .w_full()
    .gap(6)
    .child(
      actionButton(t, {
        id: 'act-peek',
        icon: ICONS.peek,
        label: 'Peek',
        disabled: isDemo,
        tooltip: isDemo
          ? 'Unavailable in synthetic demo mode'
          : 'Temporarily peek at this live terminal',
        onClick: (cx) => handlers.onPeekAgent(planet, cx),
      }),
    )
    .child(
      actionButton(t, {
        id: 'act-assist',
        icon: ICONS.assist,
        label: 'Assist',
        danger: planet.status === 'blocked',
        disabled: assistDisabled,
        tooltip: isReplay
          ? 'Return to Live before assisting a terminal'
          : isDemo
            ? 'Unavailable in synthetic demo mode'
            : 'Open live terminal window over scene to respond',
        onClick: (cx) => handlers.onAssistAgent(planet, cx),
      }),
    )
    .child(
      actionButton(t, {
        id: 'act-focus',
        icon: ICONS.focus,
        label: 'Focus',
        disabled: focusDisabled,
        tooltip: isDemo
          ? 'Unavailable in synthetic demo mode'
          : planet.paneId === null
            ? 'Moon has no pane; use Peek or Assist'
            : 'Focus this agent in its workspace',
        onClick: (cx) => handlers.onFocusAgent(planet, cx),
      }),
    )
    .child(
      actionButton(t, {
        id: 'act-pin',
        icon: ICONS.pin,
        label: planet.pinned === true ? 'Unpin' : 'Pin',
        active: planet.pinned === true,
        disabled: isDemo || isReplay || planet.pinned === null,
        tooltip: isDemo
          ? 'Unavailable in synthetic demo mode'
          : isReplay
            ? 'Return to Live before pinning an agent'
            : planet.pinned === null
              ? 'Pin is unavailable for agents without a pane'
              : 'Pin agent to top of agent lists',
        onClick: (cx) => handlers.onTogglePinAgent(planet, cx),
      }),
    );

  return inspectorFrame(
    props,
    bodyLabel(planet),
    `${formatRoleHeading(planet.role)} · ${planet.address}`,
    body,
    footer,
  );
}

function renderMachineInspector(props: InspectorProps, machine: Machine): NativeElement {
  const { t, index, nowMs, handlers } = props;
  const systems = index.systemsByMachine.get(machine.id) ?? [];
  const connLabel = formatConnection(machine.connection, machine.lastSeenMs, nowMs);
  const connMuted = machine.connection !== 'connected';

  const showAllSystems = props.expandedLists.has('insp-machine-systems');
  const selectedSystemId = props.selection.kind === 'system' ? props.selection.systemId : null;
  const systemsSample = showAllSystems
    ? { shown: systems, remainder: 0 }
    : sampleWithPriority(systems, MAX_INSPECTOR_ROWS, (sys) => sys.attentionCount > 0, {
        isSelected: (sys) => selectedSystemId !== null && sys.id === selectedSystemId,
      });

  const body: NativeElement[] = [
    v_flex()
      .gap(6)
      .child(kvRow(t, 'Connection', connLabel, connMuted))
      .child(kvRow(t, 'Working agents', String(machine.workingCount)))
      .child(kvRow(t, 'Needs you', String(machine.attentionCount)))
      .child(kvRow(t, 'GPU', machine.gpuUtilization ?? 'Unknown', machine.gpuUtilization === null)),
    hairlineH(t),
    v_flex()
      .gap(6)
      .child(sectionEyebrow(t, 'Systems on Machine', String(systems.length)))
      .children(
        systemsSample.shown.map((sys) =>
          h_flex()
            .id(`insp-m-sys-${sys.id}`)
            .px(8)
            .py(8)
            .justify_between()
            .items_center()
            .bg(t.cardBg)
            .when(sys.attentionCount > 0, (el) => el.border_l(2).border_color(t.blocked))
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              handlers.onZoomSystem(sys.id, cx);
            })
            .child(
              v_flex()
                .min_w(0)
                .gap(2)
                .child(
                  div().text_size(13).font_semibold().text_color(t.text).truncate().child(sys.name),
                )
                .child(
                  div()
                    .text_size(11.5)
                    .text_color(t.textDim)
                    .truncate()
                    .child(sys.recentActivity ?? 'Quiet'),
                ),
            )
            .child(div().flex_none().text_size(12).text_color(t.textMuted).child('Open')),
        ),
      )
      .when(
        systemsSample.remainder > 0 || (showAllSystems && systems.length > MAX_INSPECTOR_ROWS),
        (el) =>
          el.child(
            actionButton(t, {
              id: 'insp-systems-toggle',
              label:
                systemsSample.remainder > 0
                  ? `+${systemsSample.remainder} more · Show all ${systems.length} systems`
                  : `Show top ${MAX_INSPECTOR_ROWS} systems`,
              onClick: (cx) => handlers.onToggleExpandedList('insp-machine-systems', cx),
            }),
          ),
      ),
  ];

  const footer = actionButton(t, {
    id: 'insp-zoom-machine',
    label: 'View machine',
    onClick: (cx) => handlers.onZoomMachine(machine.id, cx),
  });

  return inspectorFrame(
    props,
    machine.displayName,
    `Machine · ${systems.length} ${systems.length === 1 ? 'system' : 'systems'}`,
    body,
    footer,
  );
}

function renderSystemInspector(props: InspectorProps, sys: System): NativeElement {
  const { t, index, handlers } = props;
  const peers = index.peersBySystem.get(sys.id) ?? [];

  const showAllSystemPeers = props.expandedLists.has('insp-system-peers');
  const selectedBodyId = props.selection.kind === 'body' ? props.selection.bodyId : null;
  const peersSample = showAllSystemPeers
    ? { shown: peers, remainder: 0 }
    : sampleBodiesWithCap(peers, MAX_INSPECTOR_ROWS, selectedBodyId);

  const body: NativeElement[] = [
    v_flex()
      .gap(6)
      .child(kvRow(t, 'Machine', sys.machineName))
      .child(kvRow(t, 'Folder', sys.folder ?? 'Unknown', sys.folder === null))
      .child(kvRow(t, 'Branch', sys.branch ?? 'none', sys.branch === null))
      .child(kvRow(t, 'Moons', String(sys.moonCount))),
    hairlineH(t),
    v_flex()
      .gap(6)
      .child(sectionEyebrow(t, 'Planets', String(peers.length)))
      .children(
        peersSample.shown.map((p) =>
          h_flex()
            .id(`insp-s-peer-${p.id}`)
            .px(8)
            .py(8)
            .justify_between()
            .items_center()
            .bg(t.cardBg)
            .when(p.status === 'blocked', (el) => el.border_l(2).border_color(t.blocked))
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              handlers.onSelectPlanet(p.id, cx);
            })
            .child(
              v_flex()
                .min_w(0)
                .gap(2)
                .child(
                  div().text_size(13).font_semibold().text_color(t.text).truncate().child(p.label),
                )
                .child(div().text_size(11.5).text_color(t.textDim).truncate().child(p.address)),
            )
            .child(statusBadge(t, p.status, { compact: true })),
        ),
      )
      .when(
        peersSample.remainder > 0 || (showAllSystemPeers && peers.length > MAX_INSPECTOR_ROWS),
        (el) =>
          el.child(
            actionButton(t, {
              id: 'insp-peers-toggle',
              label:
                peersSample.remainder > 0
                  ? `+${peersSample.remainder} more · Show all ${peers.length} planets`
                  : `Show top ${MAX_INSPECTOR_ROWS} planets`,
              onClick: (cx) => handlers.onToggleExpandedList('insp-system-peers', cx),
            }),
          ),
      ),
  ];

  const footer = actionButton(t, {
    id: 'insp-zoom-sys',
    label: 'Open system',
    onClick: (cx) => handlers.onZoomSystem(sys.id, cx),
  });

  return inspectorFrame(props, sys.name, `System · ${sys.machineName}`, body, footer);
}

function renderExchangeInspector(props: InspectorProps, ex: ExchangeItem): NativeElement {
  const { t, nowMs, handlers } = props;
  const obsAgo = formatAgeAgo(ex.atMs, nowMs);
  const obsText = obsAgo !== null ? `${formatClock(ex.atMs)} (${obsAgo})` : formatClock(ex.atMs);

  const body: NativeElement[] = [
    v_flex()
      .gap(6)
      .child(kvRow(t, 'From', ex.fromLabel))
      .child(kvRow(t, 'To', ex.toLabel))
      .child(kvRow(t, 'Observed', obsText)),
    hairlineH(t),
    v_flex()
      .gap(6)
      .child(sectionEyebrow(t, 'Summary'))
      .child(div().text_size(14).text_color(t.text).child(ex.summary)),
    hairlineH(t),
    v_flex()
      .gap(6)
      .child(sectionEyebrow(t, 'Payload'))
      .child(
        div()
          .text_size(13)
          .text_color(ex.body ? t.textMuted : t.textDim)
          .child(ex.body ?? 'Message body not retained under current recording policy.'),
      ),
  ];

  const footer = h_flex()
    .w_full()
    .gap(6)
    .child(
      actionButton(t, {
        id: 'ex-goto-from',
        label: 'Sender',
        onClick: (cx) => handlers.onSelectPlanet(ex.fromId, cx),
      }),
    )
    .child(
      actionButton(t, {
        id: 'ex-goto-to',
        label: 'Recipient',
        onClick: (cx) => handlers.onSelectPlanet(ex.toId, cx),
      }),
    );

  return inspectorFrame(
    props,
    'Observed Shuttle',
    `${ex.fromLabel} -> ${ex.toLabel}`,
    body,
    footer,
  );
}

function renderWorkstationInspector(props: InspectorProps, ws: WorkstationItem): NativeElement {
  const { t, index, handlers } = props;
  const associated: Body[] = [];
  for (const id of ws.bodyIds) {
    const b = index.bodyById.get(id);
    if (b !== undefined) associated.push(b);
  }
  const conflictsLabel = ws.hasConflicts === null ? 'Unknown' : ws.hasConflicts ? 'Yes' : 'None';

  const body: NativeElement[] = [
    v_flex()
      .gap(6)
      .child(kvRow(t, 'Machine', ws.machineName))
      .child(kvRow(t, 'Repository', ws.repository))
      .child(kvRow(t, 'Path', ws.path))
      .child(kvRow(t, 'Branch', ws.branch ?? 'detached', ws.branch === null))
      .child(kvRow(t, 'Revision', ws.revision ?? 'Unknown', ws.revision === null))
      .child(
        kvRow(
          t,
          'Changed files',
          ws.changedFiles !== null ? String(ws.changedFiles) : 'Unknown',
          ws.changedFiles === null,
        ),
      )
      .child(kvRow(t, 'Conflicts', conflictsLabel, ws.hasConflicts === null)),
    hairlineH(t),
    v_flex()
      .gap(6)
      .child(sectionEyebrow(t, 'Active Processes (Non-Agent)', String(ws.activeProcesses.length)))
      .children(
        ws.activeProcesses.length > 0
          ? ws.activeProcesses.map((proc) =>
              div().px(8).py(6).bg(t.cardBg).text_size(12).text_color(t.textMuted).child(proc),
            )
          : [
              div()
                .text_size(12)
                .text_color(t.textDim)
                .child('No background build processes observed'),
            ],
      ),
    hairlineH(t),
    v_flex()
      .gap(6)
      .child(sectionEyebrow(t, 'Associated Agents', String(associated.length)))
      .children(
        associated.map((p) =>
          h_flex()
            .id(`ws-agent-${p.id}`)
            .px(8)
            .py(7)
            .justify_between()
            .items_center()
            .bg(t.cardBg)
            .cursor_pointer()
            .hover((s) => s.bg(t.hoverBg))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              handlers.onSelectPlanet(p.id, cx);
            })
            .child(div().text_size(12.5).font_medium().text_color(t.text).child(bodyLabel(p)))
            .child(statusBadge(t, p.status, { compact: true })),
        ),
      ),
  ];

  return inspectorFrame(props, ws.repository, `Workstation · ${ws.branch ?? 'detached'}`, body);
}

function renderStationInspector(
  props: InspectorProps,
  factory: Factory,
  factoryIndex: FactoryIndex,
  station: Station | null,
  allLaneCards: readonly Card[],
  isUnclassified: boolean,
): NativeElement {
  const { t, laneFilter, laneSearchInput, familyEpicNumber, nowMs, handlers } = props;

  const filtered = filterLane(allLaneCards, laneFilter, factoryIndex.cardSearchText);
  const family = familyEpicNumber !== null ? computeFamily(factory, familyEpicNumber) : null;
  const familyIdSet =
    family !== null
      ? new Set<string>([
          ...(family.parentIssueId !== null ? [family.parentIssueId] : []),
          ...family.childIssueIds,
        ])
      : null;

  const presenceNote = station ? formatPresenceNote(station.presence) : null;
  const summaryParts: NativeElement[] = [];

  if (station) {
    if (presenceNote !== null) {
      summaryParts.push(
        v_flex()
          .p(8)
          .gap(3)
          .bg(station.presence === 'board-only' ? t.discrepancyFill : t.cardBg)
          .border_l(2)
          .border_color(station.presence === 'board-only' ? t.discrepancy : t.borderStrong)
          .child(
            div()
              .text_size(11)
              .font_semibold()
              .text_color(station.presence === 'board-only' ? t.discrepancy : t.textMuted)
              .child(presenceNote.title),
          )
          .child(div().text_size(12).text_color(t.text).child(presenceNote.detail)),
      );
    }

    const flowKnown = station.metrics.arrivals !== null && station.metrics.departures !== null;
    summaryParts.push(
      v_flex()
        .gap(4)
        .child(
          kvRow(
            t,
            'Flow (arr / exit)',
            flowKnown ? `${station.metrics.arrivals} / ${station.metrics.departures}` : 'Unknown',
            !flowKnown,
          ),
        )
        .child(
          kvRow(
            t,
            'Retries',
            station.metrics.retries !== null ? String(station.metrics.retries) : 'Unknown',
            station.metrics.retries === null,
          ),
        )
        .child(
          kvRow(
            t,
            'Wait share',
            station.metrics.waitingShare ?? 'Unknown',
            station.metrics.waitingShare === null,
          ),
        ),
    );

    if (station.exits.length > 0) {
      summaryParts.push(
        hairlineH(t),
        v_flex()
          .gap(4)
          .child(sectionEyebrow(t, `Legal exits (${station.exits.length})`))
          .children(
            station.exits.map((ex) =>
              h_flex()
                .py(2)
                .justify_between()
                .gap(8)
                .text_size(11.5)
                .child(div().flex_none().text_color(t.text).child(`-> ${ex.label}`))
                .child(
                  div()
                    .min_w(0)
                    .text_color(t.textDim)
                    .truncate()
                    .tooltip(ex.condition)
                    .child(ex.condition),
                ),
            ),
          ),
      );
    }
  }

  // Station queue is the ONLY primary scrolling region (no outer inspector scroll to lose on Back).
  const fromStationId = station?.id ?? null;
  const emptyLaneText =
    station?.presence === 'blueprint-only'
      ? 'Unavailable on this board.'
      : 'No cards match the filter.';

  const rowHeights = filtered.map((card) =>
    card.waitReason !== null || card.discrepancy !== null ? LANE_ROW_DETAIL_H : LANE_ROW_COMPACT_H,
  );
  let totalLaneHeight = 0;
  for (const h of rowHeights) totalLaneHeight += h;

  const { summaryCap, listHeight: laneListHeight } = computeStationQueueHeight({
    canvasHeight: props.canvasHeight,
    hasStation: station !== null,
    hasPresenceNote: presenceNote !== null,
    exitCount: station?.exits.length ?? 0,
    totalContentHeight: totalLaneHeight,
  });

  const laneScrollHandle = props.laneScrollHandle ?? null;
  const subtitle =
    station?.presence === 'blueprint-only'
      ? `${factory.name} · Unavailable on board`
      : `${factory.name} · ${allLaneCards.length} recorded cards`;

  return v_flex()
    .w(INSPECTOR_W)
    .h_full()
    .flex_none()
    .bg(t.panelDenseBg)
    .border_l(1)
    .border_color(t.hairline)
    .child(
      inspectorHeader(
        props,
        isUnclassified
          ? 'Station: Unclassified'
          : `${station?.code ?? ''} · ${station?.label ?? ''}`,
        subtitle,
      ),
    )
    .child(hairlineH(t))
    .when(summaryParts.length > 0 && summaryCap > 0, (el) =>
      el
        .child(
          v_flex()
            .id('station-summary-scroll')
            .w_full()
            .flex_none()
            .h(summaryCap)
            .overflow_y_scrollbar()
            .px(16)
            .py(10)
            .gap(8)
            .children(summaryParts),
        )
        .child(hairlineH(t)),
    )
    .child(
      v_flex()
        .w_full()
        .h(76)
        .flex_none()
        .justify_center()
        .px(16)
        .gap(6)
        .child(
          sectionEyebrow(t, 'Station Queue', `${filtered.length} of ${allLaneCards.length} shown`),
        )
        .child(
          div()
            .w_full()
            .px(9)
            .py(6)
            .bg(t.cardBg)
            .border(1)
            .border_color(t.borderStrong)
            .text_size(12.5)
            .text_color(t.text)
            .child(Input.new(laneSearchInput)),
        ),
    )
    .child(hairlineH(t))
    .child(
      v_flex()
        .w_full()
        .flex_1()
        .min_h(0)
        .px(16)
        .py(8)
        .child(
          filtered.length > 0 && laneListHeight > 0
            ? v_flex()
                .relative()
                .w_full()
                .h(laneListHeight)
                .child(
                  v_virtual_list(
                    'station-lane-rows',
                    filtered.length,
                    rowHeights,
                    (idx) => filtered[idx]?.id ?? String(idx),
                    (range) =>
                      filtered
                        .slice(range.start, range.end)
                        .map((card, offset) =>
                          renderLaneRow(
                            t,
                            card,
                            rowHeights[range.start + offset] ?? LANE_ROW_COMPACT_H,
                            familyIdSet,
                            nowMs,
                          ),
                        ),
                  )
                    .size_full()
                    .when(laneScrollHandle !== null, (el) =>
                      laneScrollHandle ? el.track_scroll(laneScrollHandle) : el,
                    )
                    .on_item_click((cardId, cx) => {
                      cx.stop_propagation();
                      handlers.onSelectIssue(factory.id, cardId, fromStationId, cx);
                    }),
                )
                .child(Scrollbar.vertical('station-lane-rows').absolute().inset_0())
            : div().text_size(12.5).text_color(t.textDim).child(emptyLaneText),
        ),
    );
}

function renderLaneRow(
  t: UiTokens,
  card: Card,
  rowHeight: number,
  familyIdSet: ReadonlySet<string> | null,
  nowMs: number,
): NativeElement {
  const meta = ISSUE_GLYPH_META[card.kind];
  const inFamily = familyIdSet?.has(card.id) ?? false;
  const dimmed = familyIdSet !== null && !inFamily;
  const hasDiscrepancy = card.discrepancy !== null;

  return v_flex()
    .w_full()
    .h(rowHeight)
    .flex_none()
    .pb(6)
    .child(
      v_flex()
        .w_full()
        .flex_1()
        .justify_center()
        .px(9)
        .gap(3)
        .bg(inFamily ? t.familyFill : t.cardBg)
        .when(inFamily, (el) => el.border_l(2).border_color(t.familyHighlight))
        .when(!inFamily && hasDiscrepancy, (el) => el.border_l(2).border_color(t.discrepancy))
        .when(!(inFamily || hasDiscrepancy) && card.urgent, (el) =>
          el.border_l(2).border_color(t.urgent),
        )
        .when(dimmed, (el) => el.opacity(0.42))
        .cursor_pointer()
        .hover((s) => s.bg(t.hoverBg))
        .child(
          h_flex()
            .w_full()
            .items_center()
            .justify_between()
            .gap(6)
            .child(
              h_flex()
                .items_center()
                .gap(6)
                .min_w(0)
                .child(div().text_size(12).text_color(meta.color(t)).child(meta.glyph))
                .child(
                  div()
                    .flex_none()
                    .text_size(12)
                    .font_semibold()
                    .text_color(t.textMuted)
                    .child(formatCardNumber(card.number)),
                )
                .child(div().text_size(13).text_color(t.text).truncate().child(card.title)),
            )
            .when(card.placedAtMs !== null, (w) =>
              w.child(
                div()
                  .flex_none()
                  .text_size(11)
                  .text_color(t.textDim)
                  .child(`Placed ${formatAgeLabel(card.placedAtMs, nowMs)}`),
              ),
            ),
        )
        .when(card.waitReason !== null || hasDiscrepancy, (w) =>
          w.child(
            div()
              .text_size(11.5)
              .text_color(hasDiscrepancy ? t.discrepancy : t.textDim)
              .truncate()
              .child(card.waitReason ?? '◆ Board discrepancy'),
          ),
        ),
    );
}

function renderIssueInspector(
  props: InspectorProps,
  factory: Factory,
  factoryIndex: FactoryIndex,
  card: Card,
  fromStation: Station | null,
): NativeElement {
  const { t, nowMs, handlers } = props;

  const meta = ISSUE_GLYPH_META[card.kind];
  const station =
    card.stationId !== null ? (factoryIndex.stationById.get(card.stationId) ?? null) : null;
  const parentCard =
    card.parentNumber !== null ? (factoryIndex.cardByNumber.get(card.parentNumber) ?? null) : null;
  const familyTargetNumber = card.isParent ? card.number : card.parentNumber;
  const stationLabel = station ? `${station.code} · ${station.label}` : 'Unclassified';
  const kindValue =
    card.kindSource !== null
      ? `${meta.glyph} ${meta.label} (${KIND_SOURCE_LABEL[card.kindSource]})`
      : `${meta.glyph} ${meta.label}`;
  const placedAgo = formatAgeAgo(card.placedAtMs, nowMs);

  const body: NativeElement[] = [];

  if (fromStation !== null) {
    body.push(
      h_flex()
        .id('issue-back-lane')
        .px(8)
        .py(6)
        .gap(6)
        .items_center()
        .bg(t.cardBg)
        .text_size(12)
        .text_color(t.textMuted)
        .cursor_pointer()
        .hover((s) => s.bg(t.hoverBg).text_color(t.text))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onBackToStation(factory.id, fromStation.id, card.id, cx);
        })
        .child(svg(ICONS.back).size(15).flex_none().text_color(t.textMuted))
        .child(`Back to ${fromStation.label} station`),
    );
  }

  if (card.discrepancy !== null) {
    body.push(
      v_flex()
        .p(10)
        .gap(4)
        .bg(t.discrepancyFill)
        .border_l(2)
        .border_color(t.discrepancy)
        .child(
          div()
            .text_size(11)
            .font_semibold()
            .text_color(t.discrepancy)
            .child('◆ BOARD DISCREPANCY'),
        )
        .child(div().text_size(12.5).text_color(t.text).child(card.discrepancy)),
    );
  }

  body.push(
    v_flex()
      .gap(7)
      .child(div().text_size(15).font_semibold().text_color(t.text).child(card.title))
      .child(kvRow(t, 'Station', stationLabel, card.stationId === null))
      .child(kvRow(t, 'Tracker state', TRACKER_STATE_LABEL[card.trackerState]))
      .child(kvRow(t, 'Kind', kindValue, card.kind === 'unknown'))
      .child(kvRow(t, 'Placed', placedAgo ?? 'Unknown', placedAgo === null))
      .child(kvRow(t, 'Seat', card.seatLabel ?? 'unassigned', card.seatLabel === null))
      .child(kvRow(t, 'Worktree', card.worktreePath ?? 'none', card.worktreePath === null))
      .child(
        kvRow(
          t,
          'Pull request',
          card.prNumber !== null ? `#${card.prNumber}` : 'none',
          card.prNumber === null,
        ),
      ),
  );

  if (parentCard) {
    body.push(
      hairlineH(t),
      h_flex()
        .id('issue-parent-btn')
        .px(8)
        .py(8)
        .justify_between()
        .items_center()
        .bg(t.cardBg)
        .border_l(2)
        .border_color(t.familyHighlight)
        .cursor_pointer()
        .hover((s) => s.bg(t.hoverBg))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onSelectIssue(factory.id, parentCard.id, null, cx);
        })
        .child(
          div()
            .text_size(12.5)
            .text_color(t.familyHighlight)
            .truncate()
            .child(`Parent ${formatCardNumber(parentCard.number)} · ${parentCard.title}`),
        )
        .child(div().flex_none().text_size(12).text_color(t.textMuted).child('Open')),
    );
  }

  if (card.childNumbers.length > 0) {
    body.push(
      hairlineH(t),
      v_flex()
        .gap(5)
        .child(sectionEyebrow(t, 'Child Cards', `${card.childNumbers.length} linked`))
        .child(
          div()
            .text_size(12.5)
            .text_color(t.textMuted)
            .child(card.childNumbers.map((n) => `#${n}`).join(', ')),
        ),
    );
  }

  if (card.latestEvidence) {
    body.push(
      hairlineH(t),
      v_flex()
        .gap(5)
        .child(sectionEyebrow(t, 'Latest Evidence'))
        .child(div().text_size(13).text_color(t.textMuted).child(card.latestEvidence)),
    );
  }

  const footer = h_flex()
    .w_full()
    .gap(6)
    .child(
      actionButton(t, {
        id: 'iss-show-family',
        label: 'Show family',
        active: familyTargetNumber !== null && props.familyEpicNumber === familyTargetNumber,
        disabled: familyTargetNumber === null,
        tooltip:
          familyTargetNumber === null
            ? 'Card has no parent or child family on this board'
            : `Highlight parent #${familyTargetNumber} and its children across stations`,
        onClick: (cx) => {
          if (familyTargetNumber !== null) handlers.onShowFamily(familyTargetNumber, cx);
        },
      }),
    )
    .child(
      actionButton(t, {
        id: 'iss-locate-agent',
        label: 'Locate agent',
        disabled: card.bodyId === null,
        tooltip:
          card.bodyId === null ? 'No live agent assigned to this card' : 'Visit agent planet',
        onClick: (cx) => {
          if (card.bodyId) handlers.onZoomPlanet(card.bodyId, cx);
        },
      }),
    )
    .child(
      actionButton(t, {
        id: 'iss-open-gh',
        label: 'GitHub',
        disabled: card.url === null,
        tooltip: card.url ?? 'No URL recorded',
        onClick: (cx) => {
          if (card.url) handlers.onOpenExternalUrl(card.url, cx);
        },
      }),
    );

  return inspectorFrame(
    props,
    formatCardNumber(card.number),
    `${factory.repository} · ${station?.label ?? 'Unclassified'}`,
    body,
    footer,
  );
}

function renderNeedsYouInspector(
  props: InspectorProps,
  items: readonly AttentionItem[],
): NativeElement {
  const { t, snapshot, index, nowMs, isReplay, expandedLists, handlers } = props;
  const showAllAttention = expandedLists.has('attention');
  const visibleItems = showAllAttention ? items : items.slice(0, MAX_ATTENTION_ITEMS);
  const hiddenCount = items.length - visibleItems.length;

  const body: NativeElement[] = [
    div()
      .text_size(12.5)
      .text_color(t.textMuted)
      .child(
        'Distinct agents explicitly requesting input, ordered oldest first. Factory decisions are tracked separately.',
      ),
    ...(visibleItems.length > 0
      ? visibleItems.map((item) => {
          const planet = index.bodyById.get(item.bodyId);
          return v_flex()
            .id(`needs-item-${item.id}`)
            .p(11)
            .gap(7)
            .bg(t.cardBg)
            .border_l(2)
            .border_color(t.blocked)
            .child(
              h_flex()
                .justify_between()
                .items_center()
                .gap(8)
                .child(
                  h_flex()
                    .items_center()
                    .gap(6)
                    .min_w(0)
                    .child(
                      div()
                        .text_size(14)
                        .font_semibold()
                        .text_color(t.text)
                        .truncate()
                        .child(bodyLabel({ label: item.name, role: item.role })),
                    )
                    .when(item.blockedKind !== null, (badgeEl) =>
                      badgeEl.child(blockedKindBadge(t, item.blockedKind ?? 'question')),
                    ),
                )
                .child(
                  div()
                    .flex_none()
                    .text_size(11.5)
                    .font_semibold()
                    .text_color(t.blocked)
                    .child(`waiting ${formatAgeLabel(item.waitingSinceMs, nowMs)}`),
                ),
            )
            .child(
              div()
                .text_size(11.5)
                .text_color(t.textDim)
                .child(
                  `${item.machineName} / ${item.systemName}${item.parentName ? ` · parent: ${item.parentName}` : ''} · ${item.address}`,
                ),
            )
            .child(
              reportedMessage(t, item.requestSummary, 'No message reported', {
                size: 13.5,
                mutedTone: 'muted',
              }),
            )
            .when(item.lastExchange !== null, (el) =>
              el.child(
                div()
                  .text_size(12)
                  .text_color(t.textMuted)
                  .child(item.lastExchange ?? ''),
              ),
            )
            .child(
              h_flex()
                .gap(6)
                .pt(2)
                .child(
                  actionButton(t, {
                    id: `needs-inspect-${item.id}`,
                    label: 'Inspect',
                    onClick: (cx) => handlers.onZoomPlanet(item.bodyId, cx),
                  }),
                )
                .child(
                  actionButton(t, {
                    id: `needs-assist-${item.id}`,
                    icon: ICONS.assist,
                    label: 'Assist',
                    danger: true,
                    disabled: isReplay || snapshot.mode === 'demo' || planet === undefined,
                    tooltip:
                      snapshot.mode === 'demo'
                        ? 'Unavailable in synthetic demo mode'
                        : isReplay
                          ? 'Return to Live first'
                          : 'Open live terminal to answer',
                    onClick: (cx) => {
                      if (planet) handlers.onAssistAgent(planet, cx);
                    },
                  }),
                ),
            );
        })
      : [
          div()
            .py(14)
            .text_size(13.5)
            .text_color(t.working)
            .child('All quiet. No agents are waiting on you right now.'),
        ]),
    ...(hiddenCount > 0
      ? [
          actionButton(t, {
            id: 'needs-show-all',
            label: `+${hiddenCount} more waiting · Show all`,
            onClick: (cx) => handlers.onToggleExpandedList('attention', cx),
          }),
        ]
      : showAllAttention && items.length > MAX_ATTENTION_ITEMS
        ? [
            actionButton(t, {
              id: 'needs-show-less',
              label: `Show top ${MAX_ATTENTION_ITEMS} oldest`,
              onClick: (cx) => handlers.onToggleExpandedList('attention', cx),
            }),
          ]
        : []),
  ];

  return inspectorFrame(props, `Needs You (${items.length})`, 'Oldest agent requests first', body);
}

function renderEventInspector(props: InspectorProps, ev: TimelineEvent): NativeElement {
  const { t, nowMs, handlers } = props;
  const evAgo = formatAgeAgo(ev.atMs, nowMs);
  const obsText = evAgo !== null ? `${formatClock(ev.atMs)} (${evAgo})` : formatClock(ev.atMs);

  const body: NativeElement[] = [
    v_flex()
      .gap(6)
      .child(kvRow(t, 'Type', EVENT_KIND_META[ev.kind].label))
      .child(kvRow(t, 'Observed', obsText)),
    hairlineH(t),
    div().text_size(14).text_color(t.text).child(ev.detail),
  ];

  const footer =
    ev.bodyId !== null
      ? actionButton(t, {
          id: 'ev-goto-agent',
          label: 'Inspect agent',
          onClick: (cx) => {
            if (ev.bodyId) handlers.onSelectPlanet(ev.bodyId, cx);
          },
        })
      : undefined;

  return inspectorFrame(props, ev.title, `Timeline Event · ${formatClock(ev.atMs)}`, body, footer);
}
