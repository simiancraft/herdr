import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image, svg } from 'gpui-kit';
import { ART, planetThumbPath } from '../model/assets.ts';
import {
  bodyLabel,
  formatAgeAgo,
  formatAgeLabel,
  formatCardNumber,
  formatConnection,
  formatLocation,
  formatSoftwareLine,
} from '../model/format.ts';
import type { SnapshotIndex } from '../model/select.ts';
import { sampleBodiesWithCap, scanEmphasis } from '../model/select.ts';
import type {
  Body,
  ExchangeItem,
  Machine,
  ScanMode,
  SelectionTarget,
  SpacesPlusSnapshot,
  System,
  UniverseScale,
} from '../model/types.ts';
import { contextMeter, metricPill, statusBadge } from './parts/badge.ts';
import { hairlineH, sectionEyebrow } from './parts/chrome.ts';
import { planetVisual } from './parts/planet-visual.ts';
import type { UiTokens } from './theme.ts';

interface UniverseViewHandlers {
  onSelectMachine: (machineId: string, cx: Context) => void;
  onZoomMachine: (machineId: string, cx: Context) => void;
  onSelectSystem: (systemId: string, cx: Context) => void;
  onZoomSystem: (systemId: string, cx: Context) => void;
  onSelectPlanet: (planetId: string, cx: Context) => void;
  onZoomPlanet: (planetId: string, cx: Context) => void;
  onSelectExchange: (exchangeId: string, cx: Context) => void;
  onSelectWorkstation: (workstationId: string, cx: Context) => void;
  onJumpToIssue: (factoryId: string, issueNumber: number, cx: Context) => void;
  onToggleExpandedList?: (key: string, cx: Context) => void;
}

const MAX_SYSTEM_PEERS = 12;
const MAX_DOCK_ITEMS = 6;
const MAX_DOCK_EXCHANGES = 3;

export interface UniverseCanvasProps {
  canvasWidth?: number;
  canvasHeight?: number;
  expandedLists?: ReadonlySet<string>;
  t: UiTokens;
  snapshot: SpacesPlusSnapshot;
  index: SnapshotIndex;
  scale: UniverseScale;
  scan: ScanMode;
  machineId: string | null;
  systemId: string | null;
  planetId: string | null;
  selection: SelectionTarget;
  reducedMotion: boolean;
  nowMs: number;
  handlers: UniverseViewHandlers;
}

/** Main Universe / Galaxy / System / Planet canvas renderer. */
export function renderUniverseCanvas(props: UniverseCanvasProps): NativeElement {
  const { scale } = props;
  switch (scale) {
    case 'all':
      return renderUniverseScale(props);
    case 'galaxy':
      return renderGalaxyScale(props);
    case 'system':
      return renderSystemScale(props);
    case 'planet':
      return renderPlanetScale(props);
  }
}

function renderUniverseScale(props: UniverseCanvasProps): NativeElement {
  const { t, snapshot, index } = props;
  const online = snapshot.machines.filter((m) => m.connection === 'connected').length;
  return scene(
    t,
    'Universe',
    `${online} of ${snapshot.machines.length} machines online`,
    snapshot.machines.map((machine, idx) =>
      renderMachineCard(props, machine, index.systemsByMachine.get(machine.id) ?? [], idx),
    ),
    'Waiting for Herdr to report a machine.',
  );
}

function scene(
  t: UiTokens,
  title: string,
  detail: string,
  cards: NativeElement[],
  empty: string,
): NativeElement {
  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .overflow_y_scrollbar()
    .px(20)
    .py(18)
    .gap(12)
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .pb(9)
        .gap(10)
        .border_b(1)
        .border_color(t.hairline)
        .child(div().flex_1().min_w(0).text_size(20).text_color(t.text).truncate().child(title))
        .child(div().text_size(13).text_color(t.textMuted).child(detail)),
    )
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .flex_grow(1)
        .flex_shrink(0)
        .justify_center()
        .items_center()
        .gap(16)
        .children(cards.length ? cards : [div().text_color(t.textMuted).child(empty)]),
    );
}

function requestMark(t: UiTokens, count: number): NativeElement {
  return div()
    .bg(t.blockedFill)
    .px(7)
    .py(3)
    .text_size(12)
    .text_color(t.blocked)
    .child(`!  ${count} ${count === 1 ? 'needs' : 'need'} you`);
}

function drillButton(
  t: UiTokens,
  id: string,
  what: string,
  action: (cx: Context) => void,
): NativeElement {
  return h_flex()
    .id(id)
    .items_center()
    .justify_center()
    .py(5)
    .px(9)
    .gap(6)
    .cursor_pointer()
    .text_color(t.text)
    .hover((s) => s.bg(t.cyanFill).text_color(t.cyan))
    .on_click((_, cx) => {
      cx.stop_propagation();
      action(cx);
    })
    .child(svg('mods/spaces-plus/focus.svg').size(16))
    .child(div().text_size(13).child(what));
}

function renderMachineCard(
  props: UniverseCanvasProps,
  machine: Machine,
  systems: readonly System[],
  index: number,
): NativeElement {
  const { t, selection, handlers, scan, nowMs } = props;
  const active = selection.kind === 'machine' && selection.machineId === machine.id;
  const connected = machine.connection === 'connected';
  const zoom = (cx: Context) => handlers.onZoomMachine(machine.id, cx);
  const caption = formatConnection(machine.connection, machine.lastSeenMs, nowMs);
  const highlighted = [...systems].sort(
    (a, b) =>
      b.attentionCount - a.attentionCount ||
      Number(b.active) - Number(a.active) ||
      b.workingCount - a.workingCount,
  );
  const columns = Math.min(4, Math.max(1, props.snapshot.machines.length));
  const available = Math.floor(((props.canvasWidth ?? 1280) - 42) / columns) - 54;
  const side = available >= 213 ? Math.min(350, available) : 240;
  return v_flex()
    .id(`machine-card-${machine.id}`)
    .w(side + 38)
    .flex_none()
    .items_center()
    .p(10)
    .gap(5)
    .bg(active ? t.scrimSelected : t.transparent)
    .border(1)
    .border_color(active ? t.cyan : t.transparent)
    .when(scan === 'attention' && machine.attentionCount === 0, (el) => el.opacity(0.54))
    .cursor_pointer()
    .hover((s) => s.border_color(t.borderStrong).bg(t.scrimHover))
    .on_click((event, cx) => {
      if (connected && event.click_count >= 2) zoom(cx);
      else handlers.onSelectMachine(machine.id, cx);
    })
    .child(div().max_w(side).truncate().text_size(21).text_color(t.text).child(machine.displayName))
    .child(
      h_flex()
        .h(24)
        .items_center()
        .gap(10)
        .text_size(12)
        .text_color(t.textMuted)
        .child(caption)
        .when(connected && machine.attentionCount > 0, (el) =>
          el.child(requestMark(t, machine.attentionCount)),
        ),
    )
    .child(
      div()
        .relative()
        .size(side)
        .flex_none()
        .child(
          image(ART.galaxyVariants[index % ART.galaxyVariants.length] ?? ART.galaxy)
            .size(side)
            .opacity(connected ? 1 : 0.32),
        )
        .child(
          svg(ART.orbit)
            .absolute()
            .inset_0()
            .size(side)
            .text_color(active ? t.cyan : t.textMuted)
            .opacity(active ? 0.77 : 0.36),
        ),
    )
    .child(
      h_flex()
        .w_full()
        .justify_center()
        .items_center()
        .gap(12)
        .child(
          metricPill(
            t,
            '◎',
            String(systems.length),
            systems.length === 1 ? 'system' : 'systems',
            t.textMuted,
          ),
        )
        .child(
          metricPill(
            t,
            '●',
            String(machine.totalAgents),
            machine.totalAgents === 1 ? 'agent' : 'agents',
            t.text,
          ),
        )
        .when(connected, (el) =>
          el.child(metricPill(t, '◈', String(machine.workingCount), 'working', t.working)),
        ),
    )
    .child(
      v_flex()
        .w_full()
        .h(90)
        .gap(1)
        .mt(8)
        .children(highlighted.slice(0, 3).map((sys) => systemRow(t, sys, handlers, connected))),
    )
    .child(
      h_flex()
        .w_full()
        .h(32)
        .justify_between()
        .items_center()
        .border_t(1)
        .border_color(t.hairline)
        .child(
          systems.length > 3 && connected
            ? div()
                .id(`machine-more-${machine.id}`)
                .text_size(12)
                .text_color(t.link)
                .cursor_pointer()
                .hover((s) => s.text_color(t.cyan))
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  zoom(cx);
                })
                .child(`+${systems.length - 3} more`)
            : div()
                .text_size(12)
                .text_color(t.textMuted)
                .child(
                  systems.length > 3
                    ? `+${systems.length - 3} more`
                    : (machine.gpuUtilization ?? ''),
                ),
        )
        .when(connected, (el) =>
          el.child(drillButton(t, `zoom-${machine.id}`, 'View machine', zoom)),
        ),
    );
}

function systemRow(
  t: UiTokens,
  sys: System,
  handlers: UniverseViewHandlers,
  connected: boolean,
): NativeElement {
  return h_flex()
    .id(`m-sys-${sys.id}`)
    .w_full()
    .h(29)
    .items_center()
    .gap(7)
    .px(7)
    .bg(t.panelBg)
    .text_size(13)
    .text_color(t.text)
    .when(connected, (el) =>
      el
        .hover((s) => s.bg(t.hoverBg).text_color(t.cyan))
        .on_click((_, cx) => {
          cx.stop_propagation();
          handlers.onZoomSystem(sys.id, cx);
        }),
    )
    .child(div().flex_1().min_w(0).truncate().child(sys.name))
    .when(sys.attentionCount > 0 && connected, (el) =>
      el.child(div().text_color(t.blocked).child(`! ${sys.attentionCount}`)),
    )
    .child(div().text_color(t.textMuted).child(String(sys.planetIds.length)));
}

function renderGalaxyScale(props: UniverseCanvasProps): NativeElement {
  const { index, machineId, t } = props;
  const machine = machineId !== null ? index.machineById.get(machineId) : undefined;
  if (!machine) return scene(t, 'Machine', '', [], 'Select a machine in Universe.');
  const systems = index.systemsByMachine.get(machine.id) ?? [];
  return scene(
    t,
    machine.displayName,
    `${systems.length} ${systems.length === 1 ? 'system' : 'systems'}`,
    systems.map((sys) => renderSystemSummaryCard(props, sys)),
    'No systems reported on this machine.',
  );
}

function renderSystemSummaryCard(props: UniverseCanvasProps, sys: System): NativeElement {
  const { selection, handlers, t, scan, index } = props;
  const selected = selection.kind === 'system' && selection.systemId === sys.id;
  const zoom = (cx: Context) => handlers.onZoomSystem(sys.id, cx);
  const peers = index.peersBySystem.get(sys.id) ?? [];
  const selectedBodyId = selection.kind === 'body' ? selection.bodyId : null;
  const { shown: orbitSample } = sampleBodiesWithCap(peers, 9, selectedBodyId);
  return v_flex()
    .id(`system-card-${sys.id}`)
    .w(264)
    .flex_none()
    .p(10)
    .gap(6)
    .border(1)
    .border_color(selected ? t.cyan : t.hairline)
    .bg(selected ? t.cyanFill : t.scrimCard)
    .cursor_pointer()
    .when(scan === 'attention' && !sys.attentionCount, (el) => el.opacity(0.48))
    .hover((s) => s.border_color(t.cyan).bg(t.scrimCardHover))
    .on_click((e, cx) => {
      if (e.click_count >= 2) zoom(cx);
      else handlers.onSelectSystem(sys.id, cx);
    })
    .child(div().text_size(17).text_color(t.text).truncate().child(sys.name))
    .child(
      div()
        .text_size(12)
        .text_color(t.textMuted)
        .truncate()
        .child(sys.branch ?? sys.folder ?? sys.machineName),
    )
    .child(
      h_flex()
        .items_center()
        .gap(8)
        .child(
          div()
            .relative()
            .size(118)
            .flex_none()
            .child(image(ART.system).size(118))
            .child(
              div()
                .absolute()
                .top(16)
                .left(16)
                .size(86)
                .rounded(43)
                .border(1)
                .border_color(t.borderStrong),
            )
            .children(
              orbitSample.map((planet, i) => {
                const angle = (i * 2 * Math.PI) / orbitSample.length - 0.64;
                const borderColor =
                  planet.status === 'blocked'
                    ? t.blocked
                    : planet.status === 'error'
                      ? t.error
                      : t.borderStrong;
                return div()
                  .absolute()
                  .left(50 + 43 * Math.cos(angle))
                  .top(50 + 43 * Math.sin(angle))
                  .size(18)
                  .rounded(9)
                  .border(1)
                  .border_color(borderColor)
                  .child(image(planetThumbPath(planet.id)).size(16));
              }),
            ),
        )
        .child(
          v_flex()
            .gap(7)
            .child(metricPill(t, '●', String(peers.length), 'planets', t.text))
            .child(metricPill(t, '◈', String(sys.workingCount), 'working', t.working))
            .child(metricPill(t, '☾', String(sys.moonCount), 'moons', t.textMuted)),
        ),
    )
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .w_full()
        .border_t(1)
        .border_color(t.hairline)
        .child(sys.attentionCount ? requestMark(t, sys.attentionCount) : div())
        .child(drillButton(t, `zoom-${sys.id}`, 'Open system', zoom)),
    );
}

function renderSystemScale(props: UniverseCanvasProps): NativeElement {
  const { t, snapshot, index, systemId, selection, scan, reducedMotion, nowMs, handlers } = props;
  const sys = systemId !== null ? index.systemById.get(systemId) : undefined;
  if (!sys) {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .child(
        div().text_size(14).text_color(t.textMuted).child('Select a system to inspect its agents.'),
      );
  }

  const peers = index.peersBySystem.get(sys.id) ?? [];
  const width = props.canvasWidth ?? 1140;
  const height = props.canvasHeight ?? 800;
  const rowCount = Math.max(1, Math.min(4, peers.length));
  const frameSize = Math.floor(
    Math.max(162, Math.min(320, height - 530, (width - 48) / rowCount - 109)),
  );
  const peerIds = new Set(peers.map((p) => p.id));
  const sysExchanges = snapshot.exchanges.filter((e) => e.systemId === sys.id);
  const sysWorkstations = snapshot.workstations.filter((ws) =>
    ws.bodyIds.some((bid) => peerIds.has(bid)),
  );
  const assignedPeers = peers.filter((p) => p.cardNumber !== null && p.factoryId !== null);

  const selectedBodyId = selection.kind === 'body' ? selection.bodyId : null;
  const showAllPeers = props.expandedLists?.has('system-peers') === true;
  const showAllExchanges = props.expandedLists?.has('dock-exchanges') === true;
  const showAllAssignments = props.expandedLists?.has('dock-assignments') === true;
  const showAllWorkstations = props.expandedLists?.has('dock-workstations') === true;

  const { shown: visiblePeers, remainder: hiddenPeers } = showAllPeers
    ? { shown: peers, remainder: 0 }
    : sampleBodiesWithCap(peers, MAX_SYSTEM_PEERS, selectedBodyId);

  const visibleExchanges = showAllExchanges
    ? sysExchanges
    : sysExchanges.slice(0, MAX_DOCK_EXCHANGES);
  const hiddenExchanges = sysExchanges.length - visibleExchanges.length;
  const visibleAssignments = showAllAssignments
    ? assignedPeers
    : assignedPeers.slice(0, MAX_DOCK_ITEMS);
  const hiddenAssignments = assignedPeers.length - visibleAssignments.length;
  const visibleWorkstations = showAllWorkstations
    ? sysWorkstations
    : sysWorkstations.slice(0, MAX_DOCK_ITEMS);
  const hiddenWorkstations = sysWorkstations.length - visibleWorkstations.length;

  return (
    v_flex()
      .w_full()
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .px(20)
      .py(14)
      .gap(16)
      // Planet columns + shuttle connectors between active pairs
      .child(
        h_flex()
          .w_full()
          .items_center()
          .justify_center()
          .flex_grow(1)
          .flex_shrink(0)
          .flex_wrap()
          .gap(14)
          .children(
            visiblePeers.length > 0
              ? [
                  ...visiblePeers.map((peer, idx) => {
                    const moons = index.moonsByParent.get(peer.id) ?? [];
                    const blockedMoons = moons.filter((m) => m.status === 'blocked');
                    const selected = selection.kind === 'body' && selection.bodyId === peer.id;
                    const nextPeer = visiblePeers[idx + 1];
                    const shuttleBetween = nextPeer
                      ? sysExchanges.find(
                          (ex) =>
                            (ex.fromId === peer.id && ex.toId === nextPeer.id) ||
                            (ex.fromId === nextPeer.id && ex.toId === peer.id),
                        )
                      : undefined;

                    return h_flex()
                      .items_center()
                      .gap(10)
                      .child(
                        renderPeerColumn(t, peer, {
                          frameSize,
                          selected,
                          scan,
                          reducedMotion,
                          moons,
                          blockedMoons,
                          nowMs,
                          handlers,
                        }),
                      )
                      .when(shuttleBetween !== undefined, (el) =>
                        el.child(
                          renderShuttleLink(
                            t,
                            shuttleBetween as ExchangeItem,
                            shuttleBetween?.toId === peer.id,
                            selection.kind === 'exchange' &&
                              selection.exchangeId === shuttleBetween?.id,
                            scan === 'communication',
                            nowMs,
                            handlers,
                          ),
                        ),
                      );
                  }),
                  ...(hiddenPeers > 0
                    ? [
                        v_flex()
                          .id('system-peers-more')
                          .w(frameSize + 54)
                          .py(28)
                          .px(16)
                          .gap(6)
                          .items_center()
                          .justify_center()
                          .bg(t.panelBg)
                          .border(1)
                          .border_color(t.hairline)
                          .cursor_pointer()
                          .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
                          .on_click((_e, cx) => handlers.onToggleExpandedList?.('system-peers', cx))
                          .child(
                            div()
                              .text_size(22)
                              .font_semibold()
                              .text_color(t.link)
                              .child(`+${hiddenPeers}`),
                          )
                          .child(
                            div()
                              .text_size(12.5)
                              .text_color(t.textMuted)
                              .child(`Show all ${peers.length} agents`),
                          ),
                      ]
                    : showAllPeers && peers.length > MAX_SYSTEM_PEERS
                      ? [
                          v_flex()
                            .id('system-peers-fewer')
                            .px(14)
                            .py(10)
                            .items_center()
                            .justify_center()
                            .bg(t.panelBg)
                            .border(1)
                            .border_color(t.hairline)
                            .cursor_pointer()
                            .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
                            .on_click((_e, cx) =>
                              handlers.onToggleExpandedList?.('system-peers', cx),
                            )
                            .child(
                              div()
                                .text_size(12)
                                .text_color(t.textMuted)
                                .child(`Show top ${MAX_SYSTEM_PEERS}`),
                            ),
                        ]
                      : []),
                ]
              : [
                  div()
                    .p(20)
                    .bg(t.panelBg)
                    .border(1)
                    .border_color(t.hairline)
                    .text_size(13)
                    .text_color(t.textMuted)
                    .child('No active agents in this working group.'),
                ],
          ),
      )
      // Prefer reported directories when cross-system links are unavailable.
      .child(hairlineH(t))
      .child(
        snapshot.mode === 'live' &&
          !sysExchanges.length &&
          !assignedPeers.length &&
          !sysWorkstations.length
          ? renderDirectories(t, visiblePeers, handlers)
          : h_flex()
              .w_full()
              .items_start()
              .gap(14)
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(6)
                  .child(sectionEyebrow(t, 'Recent Exchanges', String(sysExchanges.length)))
                  .children(
                    sysExchanges.length > 0
                      ? [
                          ...visibleExchanges.map((ex) => {
                            const sel =
                              selection.kind === 'exchange' && selection.exchangeId === ex.id;
                            return v_flex()
                              .id(`dock-ex-${ex.id}`)
                              .p(8)
                              .gap(3)
                              .bg(t.panelBg)
                              .border(1)
                              .border_color(sel ? t.cyan : t.hairline)
                              .cursor_pointer()
                              .hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg))
                              .on_click((_e, cx) => handlers.onSelectExchange(ex.id, cx))
                              .child(
                                h_flex()
                                  .justify_between()
                                  .text_size(11.5)
                                  .child(
                                    div()
                                      .font_semibold()
                                      .text_color(t.cyanMuted)
                                      .truncate()
                                      .child(`${ex.fromLabel} -> ${ex.toLabel}`),
                                  )
                                  .child(
                                    div()
                                      .text_color(t.textDim)
                                      .child(formatAgeAgo(ex.atMs, nowMs) ?? 'unknown'),
                                  ),
                              )
                              .child(
                                div()
                                  .text_size(12)
                                  .text_color(t.textMuted)
                                  .truncate()
                                  .child(ex.summary),
                              );
                          }),
                          ...(hiddenExchanges > 0 ||
                          (showAllExchanges && sysExchanges.length > MAX_DOCK_EXCHANGES)
                            ? [
                                dockExpandButton(
                                  t,
                                  'dock-ex-toggle',
                                  hiddenExchanges > 0
                                    ? `+${hiddenExchanges} more · Show all ${sysExchanges.length}`
                                    : `Show top ${MAX_DOCK_EXCHANGES}`,
                                  (cx) => handlers.onToggleExpandedList?.('dock-exchanges', cx),
                                ),
                              ]
                            : []),
                        ]
                      : [
                          div()
                            .p(8)
                            .bg(t.panelBg)
                            .border(1)
                            .border_color(t.hairline)
                            .text_size(12)
                            .text_color(t.textDim)
                            .child('No observed exchanges yet'),
                        ],
                  ),
              )
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(6)
                  .child(sectionEyebrow(t, 'Assignments', String(assignedPeers.length)))
                  .children(
                    assignedPeers.length > 0
                      ? [
                          ...visibleAssignments.map((p) =>
                            v_flex()
                              .id(`dock-asgn-${p.id}`)
                              .p(8)
                              .gap(3)
                              .bg(t.panelBg)
                              .border(1)
                              .border_color(t.hairline)
                              .cursor_pointer()
                              .hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg))
                              .on_click((_e, cx) => {
                                if (p.factoryId && p.cardNumber !== null) {
                                  handlers.onJumpToIssue(p.factoryId, p.cardNumber, cx);
                                }
                              })
                              .child(
                                h_flex()
                                  .justify_between()
                                  .text_size(11.5)
                                  .child(
                                    div()
                                      .font_semibold()
                                      .text_color(t.link)
                                      .child(formatCardNumber(p.cardNumber)),
                                  )
                                  .child(div().text_color(t.textDim).child(p.label)),
                              )
                              .child(
                                div()
                                  .text_size(12)
                                  .text_color(t.textMuted)
                                  .truncate()
                                  .child(p.cardTitle ?? 'Assigned work order'),
                              ),
                          ),
                          ...(hiddenAssignments > 0 ||
                          (showAllAssignments && assignedPeers.length > MAX_DOCK_ITEMS)
                            ? [
                                dockExpandButton(
                                  t,
                                  'dock-asgn-toggle',
                                  hiddenAssignments > 0
                                    ? `+${hiddenAssignments} more · Show all ${assignedPeers.length}`
                                    : `Show top ${MAX_DOCK_ITEMS}`,
                                  (cx) => handlers.onToggleExpandedList?.('dock-assignments', cx),
                                ),
                              ]
                            : []),
                        ]
                      : [
                          div()
                            .p(8)
                            .bg(t.panelBg)
                            .border(1)
                            .border_color(t.hairline)
                            .text_size(12)
                            .text_color(t.textDim)
                            .child('No linked factory assignments'),
                        ],
                  ),
              )
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(6)
                  .child(sectionEyebrow(t, 'Workstations', String(sysWorkstations.length)))
                  .children(
                    sysWorkstations.length > 0
                      ? [
                          ...visibleWorkstations.map((ws) => {
                            const sel =
                              selection.kind === 'workstation' && selection.workstationId === ws.id;
                            return v_flex()
                              .id(`dock-ws-${ws.id}`)
                              .p(8)
                              .gap(3)
                              .bg(t.panelBg)
                              .border(1)
                              .border_color(sel ? t.cyan : t.hairline)
                              .cursor_pointer()
                              .hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg))
                              .on_click((_e, cx) => handlers.onSelectWorkstation(ws.id, cx))
                              .child(
                                h_flex()
                                  .justify_between()
                                  .text_size(11.5)
                                  .child(
                                    div()
                                      .font_semibold()
                                      .text_color(t.text)
                                      .truncate()
                                      .child(ws.repository),
                                  )
                                  .child(
                                    div()
                                      .text_color(t.cyanMuted)
                                      .child(ws.branch ?? ''),
                                  ),
                              )
                              .child(
                                div()
                                  .text_size(11.5)
                                  .text_color(t.textDim)
                                  .truncate()
                                  .child(
                                    `${ws.path}${ws.changedFiles !== null ? ` · ${ws.changedFiles} changed` : ''}`,
                                  ),
                              );
                          }),
                          ...(hiddenWorkstations > 0 ||
                          (showAllWorkstations && sysWorkstations.length > MAX_DOCK_ITEMS)
                            ? [
                                dockExpandButton(
                                  t,
                                  'dock-ws-toggle',
                                  hiddenWorkstations > 0
                                    ? `+${hiddenWorkstations} more · Show all ${sysWorkstations.length}`
                                    : `Show top ${MAX_DOCK_ITEMS}`,
                                  (cx) => handlers.onToggleExpandedList?.('dock-workstations', cx),
                                ),
                              ]
                            : []),
                        ]
                      : [
                          div()
                            .p(8)
                            .bg(t.panelBg)
                            .border(1)
                            .border_color(t.hairline)
                            .text_size(12)
                            .text_color(t.textDim)
                            .child('No checkout data reported'),
                        ],
                  ),
              ),
      )
  );
}

function dockExpandButton(
  t: UiTokens,
  id: string,
  label: string,
  onClick: (cx: Context) => void,
): NativeElement {
  return div()
    .id(id)
    .px(8)
    .py(5)
    .bg(t.panelBg)
    .border(1)
    .border_color(t.hairline)
    .text_size(11.5)
    .text_color(t.link)
    .cursor_pointer()
    .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
    .on_click((_e, cx) => onClick(cx))
    .child(label);
}

function renderDirectories(
  t: UiTokens,
  peers: readonly Body[],
  handlers: UniverseViewHandlers,
): NativeElement {
  const located = peers.filter((p) => p.cwd || p.branch);
  return v_flex()
    .w_full()
    .gap(7)
    .child(sectionEyebrow(t, 'Working directories', String(located.length)))
    .when(!located.length, (el) =>
      el.child(div().text_size(12).text_color(t.textDim).child('No directory reported')),
    )
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .gap(8)
        .children(
          located.map((p) => {
            const path = p.cwd ?? '';
            const parts = path.split(/[\\/]/).filter(Boolean);
            const short = parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : path;
            return v_flex()
              .id(`directory-${p.id}`)
              .min_w(0)
              .w(244)
              .flex_grow(1)
              .gap(4)
              .px(10)
              .py(8)
              .bg(t.panelBg)
              .border(1)
              .border_color(t.hairline)
              .cursor_pointer()
              .hover((st) => st.bg(t.hoverBg).border_color(t.cyan))
              .tooltip([path, p.branch].filter(Boolean).join(' · '))
              .on_click((_e, cx) => handlers.onSelectPlanet(p.id, cx))
              .child(
                div()
                  .text_size(12)
                  .text_color(t.cyanMuted)
                  .truncate()
                  .child([p.address, p.branch].filter(Boolean).join(' · ')),
              )
              .child(
                div()
                  .text_size(13)
                  .text_color(t.text)
                  .truncate()
                  .child(short || 'Directory unavailable'),
              );
          }),
        ),
    );
}

function renderPeerColumn(
  t: UiTokens,
  planet: Body,
  opts: {
    selected: boolean;
    scan: ScanMode;
    reducedMotion: boolean;
    moons: readonly Body[];
    frameSize: number;
    blockedMoons: readonly Body[];
    nowMs: number;
    handlers: UniverseViewHandlers;
  },
): NativeElement {
  const opacity = scanEmphasis(opts.scan, planet, opts.blockedMoons.length > 0);
  const borderColor = opts.selected
    ? t.cyan
    : planet.status === 'blocked'
      ? t.blocked
      : planet.status === 'error'
        ? t.error
        : t.transparent;

  const heading = planet.labelKind === 'title' && planet.software ? planet.software : planet.label;
  const modelRow =
    planet.modelName !== null || planet.software !== null
      ? formatSoftwareLine(planet)
      : (planet.title ?? 'Agent');

  return (
    v_flex()
      .id(`peer-col-${planet.id}`)
      .w(opts.frameSize + 54)
      .bg(opts.selected ? t.scrimPlanetSelected : t.scrimSoft)
      .border(1)
      .border_color(borderColor)
      .p(12)
      .gap(10)
      .items_center()
      .cursor_pointer()
      .opacity(opacity)
      .hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg))
      .on_click((e, cx) => {
        if (e.click_count >= 2) {
          opts.handlers.onZoomPlanet(planet.id, cx);
        } else {
          opts.handlers.onSelectPlanet(planet.id, cx);
        }
      })
      // Centered role/title + terminal address
      .child(
        v_flex()
          .w_full()
          .items_center()
          .gap(2)
          .child(
            h_flex()
              .items_center()
              .gap(5)
              .child(div().max_w(196).text_size(19).text_color(t.text).truncate().child(heading))
              .when(planet.pinned === true, (el) =>
                el.child(div().text_size(11).text_color(t.cyan).child('★')),
              ),
          )
          .child(
            div()
              .text_size(11)
              .text_color(t.textDim)
              .truncate()
              .child(`${planet.address} · ${planet.labelKind === 'title' ? 'terminal' : 'planet'}`),
          ),
      )
      // Aligned compact metrics strip
      .child(
        v_flex()
          .w_full()
          .gap(5)
          .px(10)
          .py(6)
          .bg(t.scrimPlate)
          .child(
            div()
              .text_size(13)
              .text_color(opts.scan === 'ownership' ? t.cyanMuted : t.textMuted)
              .truncate()
              .child(
                opts.scan === 'ownership'
                  ? `${planet.software ?? 'Agent'} · ${planet.account ?? 'account unknown'}`
                  : modelRow,
              ),
          )
          .child(
            h_flex()
              .w_full()
              .justify_between()
              .text_size(11)
              .child(
                div()
                  .text_color(opts.scan === 'consumption' ? t.cyan : t.textDim)
                  .truncate()
                  .child(
                    planet.rateLabel ??
                      (planet.sinceSource === 'terminal' ? 'Terminal status' : 'In this state'),
                  ),
              )
              .child(
                div()
                  .text_color(t.textDim)
                  .child(formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource)),
              ),
          )
          .when(planet.contextCapacity !== null || opts.scan === 'context', (el) =>
            el.child(contextMeter(t, planet.contextUsed, planet.contextCapacity, true)),
          ),
      )
      // Planet artwork + moon / attention markers
      .child(
        planetVisual(t, planet, {
          scale: 'card',
          frameSize: opts.frameSize,
          selected: opts.selected,
          reducedMotion: opts.reducedMotion,
          moons: opts.moons,
          blockedMoons: opts.blockedMoons,
          totalMoons: opts.moons.length,
          onSelectMoon: (moonId, cx) => opts.handlers.onSelectPlanet(moonId, cx),
        }),
      )
      // Current task (2-line bounded area)
      .child(
        div()
          .w_full()
          .h(44)
          .overflow_hidden()
          .text_size(13)
          .text_color(t.text)
          .child(planet.blockedRequest ?? planet.currentTask ?? planet.lastAction ?? ''),
      )
      // Status row + explicit Zoom trigger
      .child(
        h_flex()
          .w_full()
          .items_center()
          .justify_between()
          .child(
            statusBadge(t, planet.status, {
              compact: true,
              ...(planet.status === 'blocked' && planet.sinceMs !== null
                ? { suffix: formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource) }
                : {}),
            }),
          )
          .child(
            div()
              .id(`zoom-planet-${planet.id}`)
              .px(6)
              .py(2)
              .border(1)
              .border_color(t.borderStrong)
              .text_size(11)
              .text_color(t.cyanMuted)
              .hover((s) => s.border_color(t.cyan).bg(t.cyanFill))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                opts.handlers.onZoomPlanet(planet.id, cx);
              })
              .child('Zoom'),
          ),
      )
  );
}

function renderShuttleLink(
  t: UiTokens,
  ex: ExchangeItem,
  reverse: boolean,
  selected: boolean,
  emphasized: boolean,
  nowMs: number,
  handlers: UniverseViewHandlers,
): NativeElement {
  return v_flex()
    .id(`shuttle-${ex.id}`)
    .px(6)
    .py(4)
    .items_center()
    .gap(2)
    .bg(selected || emphasized ? t.cyanFill : t.panelBg)
    .border(1)
    .border_color(selected || emphasized ? t.cyan : t.hairline)
    .cursor_pointer()
    .tooltip(`${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`)
    .hover((s) => s.border_color(t.cyan))
    .on_click((_e, cx) => handlers.onSelectExchange(ex.id, cx))
    .child(
      div()
        .text_size(13)
        .text_color(t.cyanMuted)
        .child(reverse ? '◁ · ·' : '· · ▷'),
    )
    .child(div().text_size(10).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs)));
}

/** Zoomed Planet / Moon view: enlarged subject continues cleanly across the canvas behind the right inspector. */
function renderPlanetScale(props: UniverseCanvasProps): NativeElement {
  const { t, index, planetId, reducedMotion, nowMs, handlers } = props;
  const planet = planetId !== null ? index.bodyById.get(planetId) : undefined;
  if (!planet) {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .child(div().text_size(14).text_color(t.textMuted).child('No planet selected.'));
  }

  const moons = index.moonsByParent.get(planet.id) ?? [];
  const blockedMoons = moons.filter((m) => m.status === 'blocked');
  const parent = planet.parentId !== null ? (index.bodyById.get(planet.parentId) ?? null) : null;
  const softwareSubtitle = planet.account
    ? `${formatSoftwareLine(planet)} · ${planet.account}`
    : formatSoftwareLine(planet);

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .overflow_y_scrollbar()
    .items_center()
    .p(24)
    .gap(18)
    .child(
      v_flex()
        .items_center()
        .gap(4)
        .child(div().text_size(22).font_semibold().text_color(t.text).child(bodyLabel(planet)))
        .child(div().text_size(12.5).text_color(t.textMuted).child(softwareSubtitle))
        .child(div().text_size(12).text_color(t.textDim).child(formatLocation(planet))),
    )
    .child(
      planetVisual(t, planet, {
        scale: 'zoom',
        frameSize: Math.max(
          220,
          Math.min(820, (props.canvasWidth ?? 920) * 0.76, (props.canvasHeight ?? 800) - 210),
        ),
        selected: true,
        reducedMotion,
        moons,
        blockedMoons,
        totalMoons: moons.length,
        onSelectMoon: (moonId, cx) => handlers.onZoomPlanet(moonId, cx),
      }),
    )
    .when(parent !== null, (el) =>
      el.child(
        h_flex()
          .id('jump-parent-planet')
          .px(10)
          .py(5)
          .gap(6)
          .bg(t.panelBg)
          .border(1)
          .border_color(t.borderStrong)
          .text_size(12)
          .text_color(t.cyanMuted)
          .cursor_pointer()
          .hover((s) => s.border_color(t.cyan).bg(t.cyanFill))
          .on_click((_e, cx) => {
            if (parent) handlers.onZoomPlanet(parent.id, cx);
          })
          .child(`Parent planet: ${parent?.label ?? ''} (${parent?.address ?? ''}) ->`),
      ),
    )
    .when(moons.length > 0, (el) =>
      el.child(
        v_flex()
          .items_center()
          .gap(6)
          .child(
            div()
              .text_size(11)
              .font_semibold()
              .text_color(t.textMuted)
              .child(`MOONS (${moons.length})`),
          )
          .child(
            h_flex()
              .gap(10)
              .flex_wrap()
              .justify_center()
              .children(
                moons.map((m) =>
                  h_flex()
                    .id(`orbit-moon-${m.id}`)
                    .px(10)
                    .py(6)
                    .gap(8)
                    .items_center()
                    .bg(t.panelDenseBg)
                    .border(1)
                    .border_color(m.status === 'blocked' ? t.blocked : t.hairline)
                    .cursor_pointer()
                    .hover((s) => s.border_color(t.cyan))
                    .on_click((_e, cx) => handlers.onZoomPlanet(m.id, cx))
                    .child(
                      div().text_size(12.5).font_semibold().text_color(t.text).child(bodyLabel(m)),
                    )
                    .child(
                      statusBadge(t, m.status, {
                        compact: true,
                        ...(m.status === 'blocked' && m.sinceMs !== null
                          ? { suffix: formatAgeLabel(m.sinceMs, nowMs, m.sinceSource) }
                          : {}),
                      }),
                    ),
                ),
              ),
          ),
      ),
    );
}
