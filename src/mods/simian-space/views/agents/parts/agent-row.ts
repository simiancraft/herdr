import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { contextMeter } from '../../../marks/context-meter.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import { ICONS } from '../../../model/assets.ts';
import {
  bodyLabel,
  describeBodyLocation,
  formatAgentCompactLocation,
  formatAgentNowCell,
  formatSoftwareLine,
} from '../../../model/format/agent.ts';
import { formatAgeLabel, formatShortAge } from '../../../model/format/time.ts';
import type { Body, SelectionTarget, System } from '../../../model/types.ts';
import { applyKeyboardFocusMark } from '../../../ui/focus.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { ICON_SIZE, RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';

type BodyLocationSummary = ReturnType<typeof describeBodyLocation>;

export type AgentRowLayout = 'card' | 'row';

export const AGENT_COL_WIDTH = {
  name: 210,
  location: 160,
  status: 140,
  context: 130,
} as const;

export const AGENT_ROW_HEIGHT: Record<AgentRowLayout, number> = {
  card: 92,
  row: 66,
};

export interface AgentRowProps {
  readonly t: UiTokens;
  readonly body: Body;
  readonly placedSystem: System | null;
  readonly hostUnavailable: boolean;
  readonly selection: SelectionTarget;
  readonly focused: boolean;
  readonly nowMs: number;
  readonly layout: AgentRowLayout;
  readonly showContextCol: boolean;
}

/** Renders one row in the Agents priority roster in either compact card or wide table layout. */
export function renderAgentRow(props: AgentRowProps): NativeElement {
  const { t, body, placedSystem, hostUnavailable, selection, focused, nowMs, layout } = props;
  const isCard = layout === 'card';
  const selected = selection.kind === 'body' && selection.bodyId === body.id;
  const loc = describeBodyLocation(body, placedSystem);

  const row = renderAgentRowShell(t, body, selected, AGENT_ROW_HEIGHT[layout]);
  const name = renderAgentNameCell(t, body, loc, selected, isCard);
  const badge = renderAgentStatusCell(t, body, hostUnavailable, nowMs);
  const now = renderAgentNowCell(t, body, isCard);

  if (isCard) {
    return applyKeyboardFocusMark(
      row.child(
        v_flex()
          .w_full()
          .gap(SPACE.s5)
          .child(h_flex().w_full().items_center().gap(SPACE.s8).child(name).child(badge))
          .child(now),
      ),
      t,
      focused,
      'row',
    );
  }

  return applyKeyboardFocusMark(
    row
      .child(name)
      .child(renderAgentLocationCell(t, body.id, loc))
      .child(badge)
      .when(props.showContextCol, (el) =>
        el.child(
          div()
            .w(AGENT_COL_WIDTH.context)
            .child(contextMeter(t, body.contextUsed, body.contextCapacity, true)),
        ),
      )
      .child(now),
    t,
    focused,
    'row',
  );
}

function renderAgentRowShell(
  t: UiTokens,
  body: Body,
  selected: boolean,
  rowHeight: number,
): NativeElement {
  return h_flex()
    .w_full()
    .h(rowHeight)
    .flex_none()
    .px(SPACE.s12)
    .gap(SPACE.s12)
    .items_center()
    .border_b(RULE.hairline)
    .border_color(t.hairline)
    .when(selected, (el) => el.bg(t.cyanFill).border_l(RULE.accent).border_color(t.cyan))
    .when(!selected && body.status === 'blocked', (el) =>
      el.border_l(RULE.accent).border_color(t.blocked),
    )
    .when(!selected && body.status !== 'blocked', (el) =>
      el.border_l(RULE.accent).border_color(t.transparent),
    )
    .cursor_pointer()
    .hover((s) => (selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)));
}

function renderAgentNameCell(
  t: UiTokens,
  body: Body,
  loc: BodyLocationSummary,
  selected: boolean,
  isCard: boolean,
): NativeElement {
  return v_flex()
    .when(isCard, (el) => el.flex_1())
    .when(!isCard, (el) => el.w(AGENT_COL_WIDTH.name))
    .min_w(SPACE.s0)
    .gap(SPACE.s2)
    .child(
      h_flex()
        .items_center()
        .gap(SPACE.s6)
        .when(body.pinned === true, (el) =>
          el.child(svg(ICONS.pin).size(ICON_SIZE.xs).flex_none().text_color(t.cyan)),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.leadLg)
            .font_semibold()
            .text_color(selected ? t.cyan : t.text)
            .truncate()
            .child(bodyLabel(body)),
        ),
    )
    .child(
      div()
        .when(isCard, (el) => el.id(`agent-loc-compact-${body.id}`).tooltip(loc.inline))
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textDim)
        .truncate()
        .child(
          isCard
            ? formatAgentCompactLocation(body.address, loc)
            : `${body.address} · ${formatSoftwareLine(body)}`,
        ),
    );
}

function renderAgentLocationCell(
  t: UiTokens,
  bodyId: string,
  loc: BodyLocationSummary,
): NativeElement {
  const machineSubline =
    loc.separateHostMachine !== null
      ? `${loc.placedMachineName} · host: ${loc.separateHostMachine}`
      : loc.placedMachineName;

  return v_flex()
    .id(`agent-loc-wide-${bodyId}`)
    .w(AGENT_COL_WIDTH.location)
    .min_w(SPACE.s0)
    .gap(SPACE.s2)
    .tooltip(loc.inline)
    .child(
      div()
        .text_size(TEXT_SIZE.bodyLg)
        .text_color(t.textMuted)
        .truncate()
        .child(loc.placedSystemName),
    )
    .child(
      div().text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(machineSubline),
    );
}

function renderAgentStatusCell(
  t: UiTokens,
  body: Body,
  hostUnavailable: boolean,
  nowMs: number,
): NativeElement {
  const shortAge =
    body.status === 'blocked' ? formatShortAge(body.sinceMs, nowMs, body.sinceSource) : null;
  const fullAge =
    body.status === 'blocked' && body.sinceMs !== null
      ? formatAgeLabel(body.sinceMs, nowMs, body.sinceSource)
      : null;

  return div()
    .flex_none()
    .w(AGENT_COL_WIDTH.status)
    .overflow_hidden()
    .child(
      statusBadge(t, body.status, {
        compact: true,
        lastKnown: hostUnavailable,
        ...(shortAge !== null ? { suffix: shortAge } : {}),
        ...(fullAge !== null ? { tooltip: `Needs you · ${fullAge}` } : {}),
      }),
    );
}

function renderAgentNowCell(t: UiTokens, body: Body, isCard: boolean): NativeElement {
  const nowCell = formatAgentNowCell(body);
  const color: Color =
    body.status === 'blocked'
      ? nowCell.muted
        ? t.textMuted
        : t.blocked
      : nowCell.muted
        ? t.textDim
        : t.textMuted;

  return div()
    .when(!isCard, (el) => el.flex_1())
    .min_w(SPACE.s0)
    .text_size(TEXT_SIZE.lead)
    .text_color(color)
    .truncate()
    .child(nowCell.text);
}
