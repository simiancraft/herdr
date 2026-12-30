import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image, svg } from 'gpui-kit';
import { statusBadge } from '../../marks/status-badge.ts';
import { ART, planetThumbPath } from '../../model/assets.ts';
import { bodyLabel } from '../../model/format/agent.ts';
import {
  formatAttentionBadge,
  formatConnection,
  formatMachineNeedsYouRow,
  formatMachineSummary,
  formatSystemWorkingPill,
} from '../../model/format/fleet.ts';
import { formatCountNoun } from '../../model/format/grammar.ts';
import {
  isHostUnavailable,
  summarizeMachineAttentionUnavailable,
  summarizeSystemAttentionUnavailable,
} from '../../model/select/availability.ts';
import { sampleBodiesWithCap, sampleWithPriority } from '../../model/select/sample.ts';
import { hasWaitingInSubtree } from '../../model/select/subtree.ts';
import type { Body, Machine, System } from '../../model/types.ts';
import { metricPill } from '../../ui/metric-pill.ts';
import { tailLine } from '../../ui/tail-line.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import type { UniverseCanvasProps, UniverseViewHandlers } from './layout.ts';
import { drillButton, requestMark, universeScene } from './layout.ts';

const SYSTEM_CARD_W = 264;
const SYSTEM_CARD_PAD = 10;
const SYSTEM_CARD_BORDER = 1;
const SYSTEM_CARD_SUBLINE_FONT_PX = 12;

export function renderUniverseScale(props: UniverseCanvasProps): NativeElement {
  const { t, snapshot, index } = props;
  const online = snapshot.machines.filter((m) => m.connection === 'connected').length;
  return universeScene(
    t,
    'Universe',
    `${online} of ${formatCountNoun(snapshot.machines.length, 'machine', 'machines')} online`,
    snapshot.machines.map((machine, idx) =>
      renderMachineCard(props, machine, index.systemsByMachine.get(machine.id) ?? [], idx),
    ),
    'Waiting for Herdr to report a machine.',
  );
}

function renderMachineCard(
  props: UniverseCanvasProps,
  machine: Machine,
  systems: readonly System[],
  index: number,
): NativeElement {
  const { t, selection, handlers, scan, nowMs } = props;
  const remoteHelpers = props.index.remoteHelpersByMachine.get(machine.id) ?? [];
  const active = selection.kind === 'machine' && selection.machineId === machine.id;
  const unavailable = machine.connection === 'unavailable';
  const attentionSummary = summarizeMachineAttentionUnavailable(
    machine,
    props.snapshot.attentionQueue,
    props.index,
  );
  const attentionTooltip = formatMachineNeedsYouRow(
    machine.attentionCount,
    attentionSummary,
  ).tooltip;
  const zoom = (cx: Context) => handlers.onZoomMachine(machine.id, cx);
  const caption = formatConnection(machine.connection, machine.lastSeenMs, nowMs);
  const previewSystems = sampleWithPriority(
    systems,
    3,
    (sys) => sys.attentionCount > 0 || sys.active,
  ).shown.slice(0, 3);
  const columns = Math.min(4, Math.max(1, props.snapshot.machines.length));
  const available = Math.floor((props.canvasWidth - 42) / columns) - 54;
  const side = available >= 176 ? Math.min(350, available) : 240;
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
      handlers.onClickMachine(machine.id, event.click_count, cx);
    })
    .child(div().max_w(side).truncate().text_size(21).text_color(t.text).child(machine.displayName))
    .child(
      h_flex()
        .w_full()
        .min_h(24)
        .flex_wrap()
        .justify_center()
        .items_center()
        .gap(6)
        .text_size(12)
        .text_color(t.textMuted)
        .child(caption)
        .when(machine.attentionCount > 0, (el) =>
          el.child(
            requestMark(
              t,
              machine.attentionCount,
              attentionSummary.allUnavailable,
              attentionTooltip !== null
                ? { id: `machine-req-${machine.id}`, tooltip: attentionTooltip }
                : undefined,
            ),
          ),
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
            .opacity(unavailable ? 0.32 : 1),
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
        .flex_wrap()
        .justify_center()
        .items_center()
        .gap(10)
        .child(
          metricPill(t, {
            glyph: '◎',
            value: String(systems.length),
            label: systems.length === 1 ? 'system' : 'systems',
            accent: t.textMuted,
          }),
        )
        .child(
          metricPill(t, {
            glyph: '●',
            value: String(machine.totalAgents),
            label: machine.totalAgents === 1 ? 'agent' : 'agents',
            accent: t.text,
          }),
        )
        .when(!unavailable, (el) =>
          el.child(
            metricPill(t, {
              glyph: '◈',
              value: String(machine.liveWorkingCount),
              label: 'working',
              accent: t.working,
            }),
          ),
        ),
    )
    .child(
      v_flex()
        .w_full()
        .h(90)
        .gap(1)
        .mt(8)
        .children(
          previewSystems.length > 0
            ? previewSystems.map((sys) => systemRow(t, sys, handlers))
            : remoteHelpers.length > 0
              ? [
                  h_flex()
                    .id(`m-remote-${machine.id}`)
                    .w_full()
                    .h(29)
                    .items_center()
                    .gap(7)
                    .px(7)
                    .bg(t.panelBg)
                    .text_size(12.5)
                    .text_color(t.textMuted)
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hoverBg).text_color(t.cyan))
                    .on_click((_, cx) => {
                      cx.stop_propagation();
                      zoom(cx);
                    })
                    .child(div().flex_1().min_w(0).truncate().child('Hosted here, shown elsewhere'))
                    .child(div().text_color(t.textMuted).child(String(remoteHelpers.length))),
                ]
              : [],
        ),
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
          systems.length > 3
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
                .child(machine.gpuUtilization ?? ''),
        )
        .child(drillButton(t, `zoom-${machine.id}`, 'View machine', zoom)),
    );
}

function systemRow(t: UiTokens, sys: System, handlers: UniverseViewHandlers): NativeElement {
  const attentionSummary = summarizeSystemAttentionUnavailable(sys);
  const attentionTooltip = formatMachineNeedsYouRow(sys.attentionCount, attentionSummary).tooltip;
  const attentionText = formatAttentionBadge(sys.attentionCount, attentionSummary.allUnavailable, {
    compact: true,
  });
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
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg).text_color(t.cyan))
    .on_click((_, cx) => {
      cx.stop_propagation();
      handlers.onZoomSystem(sys.id, cx);
    })
    .child(div().flex_1().min_w(0).truncate().child(sys.name))
    .when(attentionText !== null, (el) => {
      const badge = div()
        .flex_none()
        .text_size(12)
        .text_color(t.blocked)
        .child(attentionText ?? '');
      if (attentionTooltip !== null) {
        badge.id(`m-sys-req-${sys.id}`).tooltip(attentionTooltip);
      }
      return el.child(badge);
    })
    .child(div().flex_none().text_color(t.textMuted).child(String(sys.planetIds.length)));
}

export function renderGalaxyScale(props: UniverseCanvasProps): NativeElement {
  const { index, machineId, t } = props;
  const machine = machineId !== null ? index.machineById.get(machineId) : undefined;
  if (!machine) return universeScene(t, 'Machine', '', [], 'Select a machine in Universe.');
  const systems = index.systemsByMachine.get(machine.id) ?? [];
  const remoteHelpers = index.remoteHelpersByMachine.get(machine.id) ?? [];
  const cards = systems.map((sys) => renderSystemSummaryCard(props, sys));
  if (remoteHelpers.length > 0) {
    cards.push(renderRemoteHelpersCard(props, remoteHelpers));
  }
  const subtitle = formatMachineSummary(systems.length, remoteHelpers.length);
  return universeScene(
    t,
    machine.displayName,
    subtitle,
    cards,
    'No systems reported on this machine.',
  );
}

function renderRemoteHelpersCard(
  props: UniverseCanvasProps,
  remoteHelpers: readonly { helper: Body; planet: Body; system: System | null }[],
): NativeElement {
  const { t, handlers } = props;
  return v_flex()
    .id('galaxy-remote-helpers')
    .w(264)
    .flex_none()
    .p(10)
    .gap(8)
    .border(1)
    .border_color(t.hairline)
    .bg(t.scrimCard)
    .child(
      div().text_size(15).font_semibold().text_color(t.text).child('Hosted here, shown elsewhere'),
    )
    .child(
      div()
        .text_size(11.5)
        .text_color(t.textDim)
        .child('These agents run here. Their systems show who needs you.'),
    )
    .child(
      v_flex()
        .gap(5)
        .children(
          remoteHelpers.map(({ helper, planet, system }) => {
            const placedMachineName = system?.machineName ?? planet.machineName;
            const targetSummary =
              helper.role === 'moon'
                ? `${planet.label} (${placedMachineName})`
                : `${system?.name ?? helper.systemName} (${placedMachineName})`;
            return v_flex()
              .id(`galaxy-remote-${helper.id}`)
              .px(8)
              .py(6)
              .gap(4)
              .bg(t.panelBg)
              .border_l(2)
              .border_color(hasWaitingInSubtree(helper, props.index) ? t.blocked : t.hairline)
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                handlers.onZoomPlanet(planet.id, cx);
              })
              .child(
                h_flex()
                  .w_full()
                  .justify_between()
                  .items_center()
                  .gap(6)
                  .child(
                    div()
                      .min_w(0)
                      .text_size(12.5)
                      .font_semibold()
                      .text_color(t.text)
                      .truncate()
                      .child(bodyLabel(helper)),
                  )
                  .child(
                    statusBadge(t, helper.status, {
                      compact: true,
                      lastKnown: isHostUnavailable(helper, props.index),
                    }),
                  ),
              )
              .child(
                h_flex()
                  .w_full()
                  .justify_between()
                  .items_center()
                  .gap(6)
                  .child(
                    div()
                      .min_w(0)
                      .text_size(11)
                      .text_color(t.textDim)
                      .truncate()
                      .child(targetSummary),
                  )
                  .child(div().flex_none().text_size(11).text_color(t.link).child('Open planet')),
              );
          }),
        ),
    );
}

function renderSystemSummaryCard(props: UniverseCanvasProps, sys: System): NativeElement {
  const { selection, handlers, t, scan, index } = props;
  const selected = selection.kind === 'system' && selection.systemId === sys.id;
  const sysAttentionSummary = summarizeSystemAttentionUnavailable(sys);
  const sysAttentionTooltip = formatMachineNeedsYouRow(
    sys.attentionCount,
    sysAttentionSummary,
  ).tooltip;
  const workingPill = formatSystemWorkingPill({
    live: sys.liveWorkingCount,
    lastKnown: sys.lastKnownWorkingCount,
  });
  const zoom = (cx: Context) => handlers.onZoomSystem(sys.id, cx);
  const peers = index.peersBySystem.get(sys.id) ?? [];
  const selectedBodyId = selection.kind === 'body' ? selection.bodyId : null;
  const { shown: orbitSample } = sampleBodiesWithCap(peers, 9, selectedBodyId, index);
  return v_flex()
    .id(`system-card-${sys.id}`)
    .w(SYSTEM_CARD_W)
    .flex_none()
    .p(SYSTEM_CARD_PAD)
    .gap(6)
    .border(SYSTEM_CARD_BORDER)
    .border_color(selected ? t.cyan : t.hairline)
    .bg(selected ? t.cyanFill : t.scrimCard)
    .cursor_pointer()
    .when(scan === 'attention' && !sys.attentionCount, (el) => el.opacity(0.48))
    .hover((s) => s.border_color(t.cyan).bg(t.scrimCardHover))
    .on_click((e, cx) => {
      handlers.onClickSystem(sys.id, e.click_count, cx);
    })
    .child(div().text_size(17).text_color(t.text).truncate().child(sys.name))
    .child(
      (() => {
        if (sys.branch === null && sys.folder !== null && sys.folder.trim().length > 0) {
          return tailLine(t, sys.folder.trim(), {
            id: `sys-folder-sub-${sys.id}`,
            tooltip: sys.folder,
            size: SYSTEM_CARD_SUBLINE_FONT_PX,
            color: t.textMuted,
          });
        }
        return div()
          .text_size(SYSTEM_CARD_SUBLINE_FONT_PX)
          .text_color(t.textMuted)
          .truncate()
          .child(sys.branch ?? sys.machineName);
      })(),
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
                const borderColor = hasWaitingInSubtree(planet, index)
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
            .child(
              metricPill(t, {
                glyph: '●',
                value: String(peers.length),
                label: peers.length === 1 ? 'planet' : 'planets',
                accent: t.text,
              }),
            )
            .child(
              metricPill(t, {
                glyph: '◈',
                value: workingPill.value,
                label: workingPill.label,
                accent: t.working,
                secondary: workingPill.secondary,
              }),
            )
            .child(
              metricPill(t, {
                glyph: '☾',
                value: String(sys.moonCount),
                label: sys.moonCount === 1 ? 'moon' : 'moons',
                accent: t.textMuted,
              }),
            ),
        ),
    )
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .w_full()
        .border_t(1)
        .border_color(t.hairline)
        .child(
          sys.attentionCount
            ? requestMark(
                t,
                sys.attentionCount,
                sysAttentionSummary.allUnavailable,
                sysAttentionTooltip !== null
                  ? { id: `sys-req-${sys.id}`, tooltip: sysAttentionTooltip }
                  : undefined,
              )
            : div(),
        )
        .child(drillButton(t, `zoom-${sys.id}`, 'Open system', zoom)),
    );
}
