import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { contextMeter } from '../../marks/context-meter.ts';
import { blockedKindBadge } from '../../marks/request-kind-badge.ts';
import { statusBadge } from '../../marks/status-badge.ts';
import { actionTooltip } from '../../model/actions.ts';
import { ICONS } from '../../model/assets.ts';
import {
  bodyLabel,
  formatBodyLocationRows,
  formatModel,
  formatRoleHeading,
  summarizeBodyMeasurements,
} from '../../model/format/agent.ts';
import { formatCardNumber } from '../../model/format/card.ts';
import { formatRequestDirectory } from '../../model/format/path.ts';
import { formatReportedRequest } from '../../model/format/request.ts';
import { formatAgeAgo, formatAgeLabel, formatClock } from '../../model/format/time.ts';
import { isHostUnavailable } from '../../model/select/availability.ts';
import { sampleBodiesWithCap } from '../../model/select/sample.ts';
import { hasWaitingInSubtree } from '../../model/select/subtree.ts';
import type { Body } from '../../model/types.ts';
import { actionButton } from '../../ui/action-button.ts';
import { sectionEyebrow } from '../../ui/eyebrow.ts';
import { kvRow } from '../../ui/key-value-row.ts';
import { kvTailRow } from '../../ui/key-value-tail-row.ts';
import { separator } from '../../ui/separator.ts';
import { tailLine } from '../../ui/tail-line.ts';
import type { InspectorProps } from './layout.ts';
import { inspectorFrame, MAX_INSPECTOR_ROWS } from './layout.ts';
import { reportedMessage } from './parts/reported-message.ts';

const BODY_REQUEST_CARD_PAD = 10;
const BODY_REQUEST_CARD_BORDER_L = 2;
const BODY_REQUEST_DIR_FONT_PX = 11.5;
const PROCESS_CARD_PAD_X = 8;
const PROCESS_CWD_FONT_PX = 11.5;

export function renderBodyInspector(props: InspectorProps, planet: Body): NativeElement {
  const { t, snapshot, index, nowMs, handlers } = props;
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
  const actions = props.bodyActionsFor(planet);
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

  const measurements = summarizeBodyMeasurements(planet);
  const requestDir = formatRequestDirectory(planet.cwd);
  const fullDir = planet.cwd !== null && planet.cwd.trim().length > 0 ? planet.cwd.trim() : null;

  const body: NativeElement[] = [
    // Status & Now first so live status and current task stay immediately prominent
    v_flex()
      .gap(8)
      .child(
        h_flex()
          .w_full()
          .items_center()
          .justify_between()
          .child(
            statusBadge(t, planet.status, {
              lastKnown: isHostUnavailable(planet, index),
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
      .when(planet.status === 'blocked', (el) =>
        el.child(
          v_flex()
            .p(BODY_REQUEST_CARD_PAD)
            .gap(6)
            .bg(t.blockedFill)
            .border_l(BODY_REQUEST_CARD_BORDER_L)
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
                  planet.blockedKind !== null
                    ? badgeEl.child(blockedKindBadge(t, planet.blockedKind))
                    : badgeEl,
                ),
            )
            .child(
              (() => {
                const req = formatReportedRequest(planet.blockedRequest);
                return div()
                  .text_size(14)
                  .text_color(req.known ? t.text : t.textMuted)
                  .child(req.text);
              })(),
            )
            .when(requestDir !== null, (dirEl) =>
              dirEl.child(
                tailLine(t, requestDir ?? '', {
                  id: `body-req-dir-${planet.id}`,
                  tooltip: planet.cwd ?? '',
                  size: BODY_REQUEST_DIR_FONT_PX,
                  color: t.textDim,
                }),
              ),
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
    separator(t),
    // Identity & Location (only reported fields take dedicated rows)
    v_flex()
      .gap(6)
      .child(kvRow(t, 'Software', planet.software ?? 'Unknown', planet.software === null))
      .child(kvRow(t, 'Model', formatModel(planet), planet.modelName === null))
      .when(measurements.hasAccount, (el) =>
        el.child(
          kvRow(
            t,
            'Account',
            `${planet.account ?? ''}${planet.accountInferred ? ' (inferred)' : ''}`,
          ),
        ),
      )
      .children(
        formatBodyLocationRows(planet, index.systemById.get(planet.systemId) ?? null).map((row) =>
          kvRow(t, row.label, row.value),
        ),
      )
      .when(planet.ownSpaceName !== null, (el) =>
        el.child(kvRow(t, 'Own space', planet.ownSpaceName ?? '')),
      )
      .when(fullDir !== null, (el) =>
        el.child(
          kvTailRow(t, 'Directory', fullDir ?? '', {
            id: `insp-body-dir-${planet.id}`,
            tooltip: planet.cwd ?? '',
          }),
        ),
      ),
  ];

  if (measurements.hasAnyResource) {
    body.push(
      separator(t),
      v_flex()
        .gap(8)
        .child(sectionEyebrow(t, 'Resources'))
        .when(measurements.hasContext, (el) =>
          el.child(contextMeter(t, planet.contextUsed, planet.contextCapacity, false)),
        )
        .when(measurements.hasRate, (el) =>
          el.child(kvRow(t, 'Token rate', planet.rateLabel ?? '')),
        )
        .when(measurements.hasModelSize, (el) =>
          el.child(kvRow(t, 'Model size', planet.modelSizeLabel ?? '')),
        )
        .when(measurements.unavailableLine !== null, (el) =>
          el.child(
            div()
              .text_size(11.5)
              .text_color(t.textDim)
              .child(measurements.unavailableLine ?? ''),
          ),
        ),
    );
  } else if (measurements.unavailableLine !== null) {
    body.push(div().text_size(11.5).text_color(t.textDim).child(measurements.unavailableLine));
  }

  const showAllMoons = props.expandedLists.has('insp-moons');
  const showAllProcesses = props.expandedLists.has('insp-processes');
  const selectedBodyId = props.selection.kind === 'body' ? props.selection.bodyId : null;
  const moonsSample = showAllMoons
    ? { shown: moons, remainder: 0 }
    : sampleBodiesWithCap(moons, MAX_INSPECTOR_ROWS, selectedBodyId, index);
  const visibleProcesses = showAllProcesses
    ? planet.processes
    : planet.processes.slice(0, MAX_INSPECTOR_ROWS);
  const hiddenProcesses = planet.processes.length - visibleProcesses.length;

  // Related work (parent, moons, non-agent processes, card link, workstation, exchanges)
  if (hasRelatedWork) {
    body.push(
      separator(t),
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
        .when(moons.length > 0, (el) =>
          el.child(
            v_flex()
              .gap(5)
              .pt(2)
              .child(
                div()
                  .text_size(11)
                  .font_semibold()
                  .text_color(t.textMuted)
                  .child(`Direct moons (${moons.length})`),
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
                    .when(hasWaitingInSubtree(m, index), (mEl) =>
                      mEl.border_l(2).border_color(t.blocked),
                    )
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hoverBg))
                    .on_click((_e, cx) => {
                      cx.stop_propagation();
                      handlers.onSelectPlanet(m.id, cx);
                    })
                    .child(
                      div().text_size(12.5).font_medium().text_color(t.text).child(bodyLabel(m)),
                    )
                    .child(
                      statusBadge(t, m.status, {
                        compact: true,
                        lastKnown: isHostUnavailable(m, index),
                      }),
                    ),
                ),
              )
              .when(
                moonsSample.remainder > 0 || (showAllMoons && moons.length > MAX_INSPECTOR_ROWS),
                (moreEl) =>
                  moreEl.child(
                    actionButton(t, {
                      id: 'insp-moons-toggle',
                      label:
                        moonsSample.remainder > 0
                          ? `+${moonsSample.remainder} more · Show all ${moons.length} direct moons`
                          : `Show top ${MAX_INSPECTOR_ROWS} direct moons`,
                      onClick: (cx) => handlers.onToggleExpandedList('insp-moons', cx),
                    }),
                  ),
              ),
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
                    .px(PROCESS_CARD_PAD_X)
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
                        tailLine(t, proc.cwd ?? '', {
                          id: `insp-proc-cwd-${proc.address}`,
                          tooltip: proc.cwd ?? '',
                          size: PROCESS_CWD_FONT_PX,
                          color: t.textMuted,
                        }),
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
                if (planet.factoryId && planet.cardKey !== null) {
                  handlers.onJumpToIssue(planet.factoryId, planet.cardKey, cx);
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
        .when(ws !== null, (el) => {
          const wsTarget = ws?.branch ?? ws?.path ?? '';
          return el.child(
            h_flex()
              .id('insp-ws-link')
              .px(8)
              .py(7)
              .gap(8)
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
                h_flex()
                  .flex_1()
                  .min_w(0)
                  .items_center()
                  .gap(4)
                  .child(
                    div()
                      .id('insp-ws-link-prefix')
                      .flex_none()
                      .text_size(12.5)
                      .text_color(t.textMuted)
                      .child('Worktree ·'),
                  )
                  .child(
                    tailLine(t, wsTarget, {
                      id: 'insp-ws-link-value',
                      tooltip: wsTarget,
                      size: 12.5,
                      color: t.textMuted,
                    }),
                  ),
              )
              .child(
                div()
                  .id('insp-ws-link-action')
                  .flex_none()
                  .text_size(12)
                  .text_color(t.textMuted)
                  .child('Details'),
              ),
          );
        })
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
      separator(t),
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
        disabled: !actions.peek.available,
        tooltip: actionTooltip(actions.peek),
        onClick: (cx) => handlers.onPeekAgent(planet, cx),
      }),
    )
    .child(
      actionButton(t, {
        id: 'act-assist',
        icon: ICONS.assist,
        label: 'Assist',
        danger: planet.status === 'blocked',
        disabled: !actions.assist.available,
        tooltip: actionTooltip(actions.assist),
        onClick: (cx) => handlers.onAssistAgent(planet, cx),
      }),
    )
    .child(
      actionButton(t, {
        id: 'act-focus',
        icon: ICONS.focus,
        label: 'Focus',
        disabled: !actions.focus.available,
        tooltip: actionTooltip(actions.focus),
        onClick: (cx) => handlers.onFocusAgent(planet, cx),
      }),
    )
    .child(
      actionButton(t, {
        id: 'act-pin',
        icon: ICONS.pin,
        label: actions.pin.label,
        active: actions.pin.active,
        disabled: !actions.pin.availability.available,
        tooltip: actionTooltip(actions.pin.availability),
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
