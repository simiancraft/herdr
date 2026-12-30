import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatAgeLabel } from '../../model/format/time.ts';
import type { Body, ExchangeItem, SelectionTarget, WorkstationItem } from '../../model/types.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import type { UniverseViewHandlers } from '../universe/layout.ts';
import { demoDockLayout } from './layout.ts';
import { renderAssignmentColumn } from './parts/assignment-list.ts';
import { renderExchangeColumn } from './parts/exchange-list.ts';
import { renderWorkstationColumn } from './parts/workstation-list.ts';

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

/** Renders the three-column system demo dock: exchanges, linked assignments, and workstations. */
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

  return demoDockLayout({
    exchangesZone: renderExchangeColumn({
      t,
      exchanges: sysExchanges,
      expanded: expandedLists.has('dock-exchanges'),
      selection,
      nowMs,
      onSelectExchange: (exchangeId, cx) => handlers.onSelectExchange(exchangeId, cx),
      onToggleExpand: (cx) => handlers.onToggleExpandedList('dock-exchanges', cx),
    }),
    assignmentsZone: renderAssignmentColumn({
      t,
      assignedPeers,
      expanded: expandedLists.has('dock-assignments'),
      onJumpToIssue: (factoryId, cardKey, cx) => handlers.onJumpToIssue(factoryId, cardKey, cx),
      onToggleExpand: (cx) => handlers.onToggleExpandedList('dock-assignments', cx),
    }),
    workstationsZone: renderWorkstationColumn({
      t,
      workstations: sysWorkstations,
      expanded: expandedLists.has('dock-workstations'),
      selection,
      onSelectWorkstation: (workstationId, cx) => handlers.onSelectWorkstation(workstationId, cx),
      onToggleExpand: (cx) => handlers.onToggleExpandedList('dock-workstations', cx),
    }),
  });
}

/** Renders an interactive exchange shuttle chip in either strip or inline peer-gap form. */
export function renderShuttleLink(props: ShuttleLinkProps): NativeElement {
  if (props.variant === 'strip') {
    return renderStripShuttleLink(props);
  }
  return renderInlineShuttleLink(props);
}

function renderStripShuttleLink(props: ShuttleLinkBaseProps): NativeElement {
  const { t, exchange: ex, selected, emphasized, nowMs, handlers } = props;
  return h_flex()
    .id(`shuttle-${ex.id}`)
    .px(SPACE.s8)
    .py(SPACE.s3)
    .items_center()
    .gap(SPACE.s6)
    .bg(selected || emphasized ? t.cyanFill : t.panelBg)
    .border(RULE.hairline)
    .border_color(selected || emphasized ? t.cyan : t.hairline)
    .cursor_pointer()
    .tooltip(`${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`)
    .hover((s) => s.border_color(t.cyan))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onSelectExchange(ex.id, cx);
    })
    .child(
      div()
        .text_size(TEXT_SIZE.caption)
        .text_color(t.cyanMuted)
        .child(`${ex.fromLabel} -> ${ex.toLabel}`),
    )
    .child(
      div().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs)),
    );
}

function renderInlineShuttleLink(
  props: ShuttleLinkBaseProps & { direction: ShuttleLinkDirection },
): NativeElement {
  const { t, exchange: ex, selected, emphasized, nowMs, handlers } = props;
  const reverse = props.direction === 'reverse';
  return v_flex()
    .id(`shuttle-${ex.id}`)
    .px(SPACE.s6)
    .py(SPACE.s4)
    .items_center()
    .gap(SPACE.s2)
    .bg(selected || emphasized ? t.cyanFill : t.panelBg)
    .border(RULE.hairline)
    .border_color(selected || emphasized ? t.cyan : t.hairline)
    .cursor_pointer()
    .tooltip(`${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`)
    .hover((s) => s.border_color(t.cyan))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onSelectExchange(ex.id, cx);
    })
    .child(
      div()
        .text_size(TEXT_SIZE.lead)
        .text_color(t.cyanMuted)
        .child(reverse ? '◁ · ·' : '· · ▷'),
    )
    .child(
      div().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs)),
    );
}
