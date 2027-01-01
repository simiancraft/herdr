import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import type { AgentRowLayout } from '../../../model/agent-row-space.ts';
import { ICONS } from '../../../model/assets.ts';
import { agentIdentity } from '../../../model/body/agent-worlds.ts';
import {
  describeBodyLocation,
  formatAgentCompactLocation,
  formatAgentNowCell,
  formatModel,
  formatSoftwareLine,
} from '../../../model/format/agent.ts';
import { formatAgeLabel, formatShortAge } from '../../../model/format/time.ts';
import type { usageSummary } from '../../../model/format/usage.ts';
import { ROLE_ICON } from '../../../model/presentation.ts';
import type { Body, SelectionTarget, System } from '../../../model/types.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { listItem } from '../../../ui/list-item.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { agentUsage } from './agent-usage.ts';
import { type PortraitSource, portrait, providerMark } from './portrait.ts';

type BodyLocationSummary = ReturnType<typeof describeBodyLocation>;

export const AGENT_COL_WIDTH = {
  portrait: 46,
  name: 142,
  provider: 144,
  location: 124,
  status: 130,
  context: 198,
} as const;

export interface AgentRowProps {
  peak?: ReturnType<typeof usageSummary> | undefined;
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
  /** The same for all rows of the list, from `agentRowHeight`. */
  readonly height: number;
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
  const need = selected ? undefined : needTone(body.status);

  const rowOptions = {
    kind: 'cells' as const,
    surface: 'plain' as const,
    tone: need ?? ('neutral' as const),
    accentBar: need ? true : ('reserve' as const),
    divider: true,
    height: props.height,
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
              .w(76)
              .flex_none()
              .tooltip(formatSoftwareLine(body))
              .truncate()
              .child(body.modelName ?? body.software ?? brand.providerLabel),
          )
          .child(now.flex_1().tooltip(formatAgentNowCell(body).text)),
      );
    }
    const usage = props.usage === 'off' ? null : agentUsage(t, body, props.peak);
    // Beside the portrait, the line of the tokens would have no room.
    if (usage && props.stacked)
      return listItem(t, {
        ...rowOptions,
        titleZone: v_flex()
          .flex_1()
          .min_w(SPACE.s0)
          .gap(SPACE.s2)
          .child(h_flex().items_center().gap(SPACE.s8).child(thumb).child(info))
          .child(usage),
      });
    if (usage) info.child(usage);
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
        .child(agentUsage(t, body, props.peak, AGENT_COL_WIDTH.context)),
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
          iconWord({
            ...ROLE_ICON[body.role],
            word: body.label,
            color: selected ? t.cyan : t.text,
          })
            .font_family(HEADING_FONT)
            .text_size(TEXT_SIZE.leadLg)
            .font_semibold(),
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

/** Both need a person. A held order no longer lists them first, so the row itself shows it. */
function needTone(status: Body['status']): 'warning' | 'error' | undefined {
  if (status === 'blocked') return 'warning';
  return status === 'error' ? 'error' : undefined;
}
