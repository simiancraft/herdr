import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatCardNumber } from '../../model/format/card.ts';
import { formatAgeAgo, formatAgeLabel } from '../../model/format/time.ts';
import type { Body, ExchangeItem, SelectionTarget, WorkstationItem } from '../../model/types.ts';
import { sectionEyebrow } from '../../ui/eyebrow.ts';
import { tailLine } from '../../ui/tail-line.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import type { UniverseViewHandlers } from '../universe/layout.ts';

const MAX_DOCK_ITEMS = 6;
const MAX_DOCK_EXCHANGES = 3;

interface SystemDemoDockProps {
  t: UiTokens;
  sysExchanges: readonly ExchangeItem[];
  assignedPeers: readonly Body[];
  sysWorkstations: readonly WorkstationItem[];
  expandedLists: ReadonlySet<string>;
  selection: SelectionTarget;
  nowMs: number;
  handlers: UniverseViewHandlers;
}

export function renderSystemDemoDock(props: SystemDemoDockProps): NativeElement {
  const {
    t,
    sysExchanges,
    assignedPeers,
    sysWorkstations,
    expandedLists,
    selection,
    nowMs,
    handlers,
  } = props;

  const showAllExchanges = expandedLists.has('dock-exchanges');
  const showAllAssignments = expandedLists.has('dock-assignments');
  const showAllWorkstations = expandedLists.has('dock-workstations');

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

  return h_flex()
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
                  const sel = selection.kind === 'exchange' && selection.exchangeId === ex.id;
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
                            .child(formatAgeAgo(ex.atMs, nowMs) ?? 'Unknown'),
                        ),
                    )
                    .child(
                      div().text_size(12).text_color(t.textMuted).truncate().child(ex.summary),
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
                        (cx) => handlers.onToggleExpandedList('dock-exchanges', cx),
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
                      if (p.factoryId && p.cardKey !== null) {
                        handlers.onJumpToIssue(p.factoryId, p.cardKey, cx);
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
                        .child(p.cardTitle ?? 'Assigned card'),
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
                        (cx) => handlers.onToggleExpandedList('dock-assignments', cx),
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
                  const sel = selection.kind === 'workstation' && selection.workstationId === ws.id;
                  return v_flex()
                    .id(`dock-ws-${ws.id}`)
                    .p(8)
                    .gap(3)
                    .bg(t.panelBg)
                    .border(1)
                    .border_color(sel ? t.cyan : t.hairline)
                    .cursor_pointer()
                    .tooltip(ws.path)
                    .hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg))
                    .on_click((_e, cx) => handlers.onSelectWorkstation(ws.id, cx))
                    .child(
                      tailLine(t, ws.repository, {
                        id: `dock-ws-repo-${ws.id}`,
                        tooltip: ws.repository,
                        size: 11.5,
                        color: t.text,
                      }).font_semibold(),
                    )
                    .when(ws.branch !== null && ws.branch.length > 0, (el) =>
                      el.child(
                        div()
                          .id(`dock-ws-branch-${ws.id}`)
                          .min_w(0)
                          .text_size(11)
                          .text_color(t.cyanMuted)
                          .truncate()
                          .child(ws.branch ?? ''),
                      ),
                    )
                    .child(tailLine(t, ws.path, { size: 11.5, color: t.textDim }))
                    .when(ws.changedFiles !== null, (el) =>
                      el.child(
                        div()
                          .text_size(11)
                          .text_color(t.textDim)
                          .child(`${ws.changedFiles} changed`),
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
                        (cx) => handlers.onToggleExpandedList('dock-workstations', cx),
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

type ShuttleLinkDirection = 'forward' | 'reverse';

interface ShuttleLinkBaseProps {
  t: UiTokens;
  exchange: ExchangeItem;
  selected: boolean;
  emphasized: boolean;
  nowMs: number;
  handlers: UniverseViewHandlers;
}

type ShuttleLinkProps =
  | (ShuttleLinkBaseProps & { variant: 'strip' })
  | (ShuttleLinkBaseProps & { variant: 'inline'; direction: ShuttleLinkDirection });

export function renderShuttleLink(props: ShuttleLinkProps): NativeElement {
  const { t, exchange: ex, selected, emphasized, nowMs, handlers } = props;
  if (props.variant === 'strip') {
    return h_flex()
      .id(`shuttle-${ex.id}`)
      .px(8)
      .py(3)
      .items_center()
      .gap(6)
      .bg(selected || emphasized ? t.cyanFill : t.panelBg)
      .border(1)
      .border_color(selected || emphasized ? t.cyan : t.hairline)
      .cursor_pointer()
      .tooltip(`${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`)
      .hover((s) => s.border_color(t.cyan))
      .on_click((_e, cx) => handlers.onSelectExchange(ex.id, cx))
      .child(div().text_size(11).text_color(t.cyanMuted).child(`${ex.fromLabel} -> ${ex.toLabel}`))
      .child(div().text_size(10.5).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs)));
  }

  const reverse = props.direction === 'reverse';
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
