import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { contextMeter } from '../../../marks/context-meter.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import { ICONS } from '../../../model/assets.ts';
import { agentIdentity } from '../../../model/body/agent-worlds.ts';
import {
  bodyLabel,
  describeBodyLocation,
  formatAgentCompactLocation,
  formatAgentNowCell,
  formatModel,
  formatSoftwareLine,
} from '../../../model/format/agent.ts';
import { formatAgeLabel, formatShortAge } from '../../../model/format/time.ts';
import type { Body, SelectionTarget, System } from '../../../model/types.ts';
import { listItem } from '../../../ui/list-item.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { type PortraitSource, portrait, providerMark } from './portrait.ts';

type BodyLocationSummary = ReturnType<typeof describeBodyLocation>;

export type AgentRowLayout = 'card' | 'row';

export const AGENT_COL_WIDTH = {
  portrait: 46,
  name: 142,
  provider: 144,
  location: 124,
  status: 130,
  context: 126,
} as const;

export const AGENT_ROW_HEIGHT: Record<AgentRowLayout, number> = {
  card: 92,
  row: 66,
};

export interface AgentRowProps {
  usage?: 'off' | 'on';
  flow?: ((body: Body, style: 'cell' | 'card') => NativeElement) | undefined;
  readonly t: UiTokens;
  readonly body: Body;
  readonly world: ReturnType<NonNullable<PortraitSource>['lookup']> | undefined;
  readonly reducedMotion: boolean;
  readonly moons: readonly Body[];
  readonly placedSystem: System | null;
  readonly hostUnavailable: boolean;
  readonly selection: SelectionTarget;
  readonly focused: boolean;
  readonly nowMs: number;
  readonly layout: AgentRowLayout;
  readonly showContextCol: boolean;
  readonly stacked?: boolean;
}

/** Renders one row in the Agents priority roster in either compact card or wide table layout. */
export function renderAgentRow(props: AgentRowProps): NativeElement {
  const { t, body, placedSystem, hostUnavailable, selection, focused, nowMs, layout } = props;
  const isCard = layout === 'card';
  const selected = selection.kind === 'body' && selection.bodyId === body.id;
  const loc = describeBodyLocation(body, placedSystem);

  const name = renderAgentNameCell(t, body, loc, selected, isCard);
  if (props.flow && !isCard)
    name.child(
      div()
        .truncate()
        .text_color(t.textMuted)
        .text_size(TEXT_SIZE.caption)
        .tooltip(loc.inline)
        .child(body.systemName),
    );
  const badge = renderAgentStatusCell(t, body, hostUnavailable, nowMs);
  const now = renderAgentNowCell(t, body, isCard);
  const blockedBar = !selected && body.status === 'blocked';

  const rowOptions = {
    kind: 'cells' as const,
    surface: 'plain' as const,
    tone: blockedBar ? ('warning' as const) : ('neutral' as const),
    accentBar: blockedBar ? true : ('reserve' as const),
    divider: true,
    height: AGENT_ROW_HEIGHT[layout],
    selected,
    focused,
    ariaRole: 'row' as const,
    interactive: true,
  };

  const thumb = portrait(t, body, props.moons, props.world?.path, props.reducedMotion);
  const brand = props.world?.identity ?? agentIdentity(body);
  const mark = providerMark(body, brand);
  if (isCard) {
    const info = v_flex().flex_1().min_w(SPACE.s0).gap(SPACE.s2);
    if (props.stacked) {
      info
        .child(name.flex_none())
        .child(h_flex().items_center().gap(SPACE.s4).child(mark).child(badge))
        .child(now);
    } else {
      info.child(h_flex().w_full().items_center().gap(SPACE.s8).child(name).child(badge)).child(
        h_flex()
          .items_center()
          .gap(SPACE.s6)
          .child(mark)
          .child(
            div()
              .text_size(TEXT_SIZE.compact)
              .text_color(t.textMuted)
              .max_w(AGENT_COL_WIDTH.provider)
              .truncate()
              .child(body.modelName ?? body.software ?? brand.providerLabel),
          )
          .child(now),
      );
    }
    info.child(compactContext(t, body, props.usage));
    return listItem(t, {
      ...rowOptions,
      gap: SPACE.s8,
      titleZone: thumb,
      cellZones: props.flow && !props.stacked ? [info, props.flow(body, 'cell')] : [info],
    });
  }

  const provider = h_flex()
    .w(AGENT_COL_WIDTH.provider)
    .items_center()
    .gap(SPACE.s6)
    .id(`agent-provider-${body.id}`)
    .tooltip(`${brand.providerLabel} · ${formatSoftwareLine(body)}`)
    .child(mark)
    .child(
      v_flex()
        .flex_1()
        .min_w(SPACE.s0)
        .gap(SPACE.s2)
        .child(
          div()
            .text_size(TEXT_SIZE.bodyLg)
            .text_color(t.textMuted)
            .truncate()
            .child(
              brand.provider === 'unknown'
                ? (body.software ?? 'Provider not known')
                : brand.providerLabel,
            ),
        )
        .child(
          div()
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textDim)
            .truncate()
            .child(formatModel(body)),
        ),
    );
  const cellZones: NativeElement[] = [
    name,
    provider,
    ...(props.flow ? [] : [renderAgentLocationCell(t, body.id, loc)]),
    badge,
  ];
  if (props.showContextCol) {
    cellZones.push(
      div()
        .w(AGENT_COL_WIDTH.context)
        .child(contextMeter(t, body.contextUsed, body.contextCapacity, true)),
    );
  }
  if (props.flow) cellZones.push(props.flow(body, 'cell'));
  cellZones.push(now);

  return listItem(t, {
    ...rowOptions,
    titleZone: thumb,
    cellZones,
  });
}

function compactContext(t: UiTokens, body: Body, usage: AgentRowProps['usage']) {
  const used = body.contextUsed,
    capacity = body.contextCapacity;
  const ratio =
    usage !== 'off' &&
    used !== null &&
    Number.isFinite(used) &&
    used >= 0 &&
    capacity !== null &&
    Number.isFinite(capacity) &&
    capacity > 0
      ? used / capacity
      : null;
  const label = usage === 'off' ? 'Off' : ratio === null ? '–' : `${Math.round(ratio * 100)}%`;
  return h_flex()
    .items_center()
    .gap(SPACE.s6)
    .text_size(TEXT_SIZE.caption)
    .text_color(t.textMuted)
    .child('CTX')
    .child(
      div()
        .w(64)
        .h(SPACE.s5)
        .bg(t.borderStrong)
        .when(ratio !== null, (el) =>
          el.child(
            div()
              .h_full()
              .w(64 * Math.min(1, ratio ?? 0))
              .bg((ratio ?? 0) >= 0.9 ? t.contextFull : t.cyan),
          ),
        ),
    )
    .child(label.padStart(5, '\u00a0'))
    .tooltip(label === '–' ? 'Context not reported' : `Context used · ${label}`);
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
            .font_family(HEADING_FONT)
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
            : `${body.address} · ${body.software ?? 'Unknown'}`,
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
