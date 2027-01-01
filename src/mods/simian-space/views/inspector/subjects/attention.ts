import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { requestKindBadge } from '../../../marks/request-kind-badge.ts';
import { actionTooltip } from '../../../model/actions.ts';
import { ICONS } from '../../../model/assets.ts';
import { describeBodyLocation } from '../../../model/format/agent.ts';
import { UNAVAILABLE_LAST_KNOWN_LABEL } from '../../../model/format/fleet.ts';
import { formatRequestDirectory } from '../../../model/format/path.ts';
import { formatReportedRequest } from '../../../model/format/request.ts';
import { formatAgeLabel } from '../../../model/format/time.ts';
import { MAX_ATTENTION_ITEMS } from '../../../model/nav/state.ts';
import { ROLE_ICON } from '../../../model/presentation.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import type { AttentionItem } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { card } from '../../../ui/card.ts';
import { disclosureToggle } from '../../../ui/disclosure.ts';
import { emptyState } from '../../../ui/empty.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { tailLine } from '../../../ui/text.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { inspectorFrame } from '../parts/inspector-header.ts';
import type { InspectorProps } from '../types.ts';

export function renderAttentionInspector(
  props: InspectorProps,
  items: readonly AttentionItem[],
): NativeElement {
  const { t, expandedLists } = props;
  const { failed, hint } = props.index.attention;
  const showAllAttention = expandedLists.has('attention');
  const visibleItems = showAllAttention ? items : items.slice(0, MAX_ATTENTION_ITEMS);
  const hiddenCount = items.length - visibleItems.length;

  const body: NativeElement[] = [
    div()
      .text_size(TEXT_SIZE.bodyLg)
      .text_color(t.textMuted)
      .child(
        !items.length && failed.length
          ? 'No agent needs you. Inspect a failed agent to see its last report.'
          : 'Agents that ask for your input, oldest first. Factory decisions are tracked separately.',
      ),
    ...(visibleItems.length > 0
      ? visibleItems.map((item) => renderAttentionCard(props, item))
      : failed.length
        ? []
        : [
            emptyState(t, {
              variant: 'inline',
              tone: 'success',
              size: 'md',
              description: 'All quiet. No agent needs you right now.',
            }).py(SPACE.s14),
          ]),
    ...renderAttentionPagination(props, items.length, hiddenCount, showAllAttention),
  ];

  if (failed.length) {
    body.push(
      div().text_color(t.error).text_size(TEXT_SIZE.bodyLg).child(`Failed (${failed.length})`),
    );
    for (const agent of failed) {
      const age = formatAgeLabel(agent.sinceMs, props.nowMs, agent.sinceSource);
      const host = isHostUnavailable(agent, props.index)
        ? `${agent.machineName} · Last known`
        : agent.machineName;
      body.push(
        card(t, {
          id: `failed-item-${agent.id}`,
          surface: 'card',
          padding: 'inset',
          gap: 'snug',
          fullWidth: false,
          itemZones: [
            iconWord({ ...ROLE_ICON[agent.role], word: agent.label, color: t.text }),
            div()
              .text_color(t.textMuted)
              .text_size(TEXT_SIZE.compact)
              .child(
                `${host} · ${agent.address} · ${agent.sinceMs === null ? 'Time unknown' : age}`,
              ),
            ...(agent.currentTask
              ? [
                  div()
                    .text_color(t.textMuted)
                    .text_size(TEXT_SIZE.compact)
                    .truncate()
                    .child(agent.currentTask),
                ]
              : []),
            button(t, {
              variant: 'action',
              id: `failed-inspect-${agent.id}`,
              icon: ICONS.info,
              label: 'Inspect',
              tooltip: 'Inspect agent',
              onClick: (cx) => props.handlers.onZoomPlanet(agent.id, cx),
            }),
          ],
        }),
      );
    }
  }
  return inspectorFrame(
    props,
    !items.length && failed.length ? 'Failed agents' : `Needs you (${items.length})`,
    failed.length ? hint : 'Oldest agent requests first',
    body,
  );
}

function renderAttentionCard(props: InspectorProps, item: AttentionItem): NativeElement {
  const { t, index } = props;
  const planet = index.bodyById.get(item.bodyId);
  const unavailable = isHostUnavailable(item, index);
  const requestDir = formatRequestDirectory(planet?.cwd ?? null);
  const loc = describeBodyLocation(item, index.systemById.get(item.systemId) ?? null);
  const metaLine = `${loc.placedSystemLabel}${item.parentName ? ` · parent: ${item.parentName}` : ''}${loc.separateHostMachine !== null ? ` · host: ${loc.separateHostMachine}` : ''} · ${item.address}`;
  const req = formatReportedRequest(item.requestSummary);

  const itemZones: NativeElement[] = [
    renderAttentionCardHeader(props, item),
    div().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(metaLine),
  ];

  if (unavailable) {
    itemZones.push(
      div()
        .text_size(TEXT_SIZE.compact)
        .font_medium()
        .text_color(t.textMuted)
        .child(UNAVAILABLE_LAST_KNOWN_LABEL),
    );
  }

  itemZones.push(
    div()
      .font_family(HEADING_FONT)
      .text_size(TEXT_SIZE.leadLg)
      .text_color(req.known ? t.text : t.textMuted)
      .child(req.text),
  );

  if (requestDir !== null) {
    itemZones.push(
      tailLine(t, requestDir, {
        id: `needs-dir-${item.id}`,
        tooltip: planet?.cwd ?? '',
        size: TEXT_SIZE.compact,
        color: t.textDim,
      }),
    );
  }

  if (item.lastExchange !== null) {
    itemZones.push(
      div().text_size(TEXT_SIZE.body).text_color(t.textMuted).child(item.lastExchange),
    );
  }

  itemZones.push(renderAttentionCardActions(props, item));

  return card(t, {
    id: `needs-item-${item.id}`,
    surface: 'card',
    tone: 'warning',
    accentBar: true,
    padding: 'inset',
    gap: 'snug',
    fullWidth: false,
    itemZones,
  });
}

function renderAttentionCardHeader(props: InspectorProps, item: AttentionItem): NativeElement {
  const { t, nowMs } = props;
  return h_flex()
    .justify_between()
    .items_center()
    .gap(SPACE.s8)
    .child(
      h_flex()
        .items_center()
        .gap(SPACE.s6)
        .min_w(SPACE.s0)
        .child(
          iconWord({
            ...ROLE_ICON[item.role],
            word: item.name,
            color: t.text,
            size: ICON_SIZE.lg,
          })
            .font_family(HEADING_FONT)
            .text_size(TEXT_SIZE.subhead)
            .font_semibold(),
        )
        .when(item.blockedKind !== null, (badgeEl) =>
          item.blockedKind !== null
            ? badgeEl.child(requestKindBadge(t, item.blockedKind))
            : badgeEl,
        ),
    )
    .child(
      div()
        .flex_none()
        .text_size(TEXT_SIZE.compact)
        .font_semibold()
        .text_color(t.blocked)
        .child(`waiting ${formatAgeLabel(item.waitingSinceMs, nowMs)}`),
    );
}

function renderAttentionCardActions(props: InspectorProps, item: AttentionItem): NativeElement {
  const { t, index, handlers } = props;
  const planet = index.bodyById.get(item.bodyId);
  const terminal = props.attentionTerminalFor(planet);

  return h_flex()
    .gap(SPACE.s6)
    .pt(SPACE.s2)
    .child(
      button(t, {
        variant: 'action',
        id: `needs-inspect-${item.id}`,
        icon: ICONS.info,
        label: 'Inspect',
        tooltip: 'Inspect agent',
        onClick: (cx) => handlers.onZoomPlanet(item.bodyId, cx),
      }),
    )
    .child(
      button(t, {
        variant: 'action',
        id: `needs-terminal-${item.id}`,
        icon: ICONS.terminal,
        label: 'Terminal',
        danger: true,
        disabled: !terminal.available,
        tooltip: actionTooltip(terminal),
        onClick: (cx) => {
          if (planet) handlers.onOpenTerminal(planet, cx);
        },
      }),
    );
}

function renderAttentionPagination(
  props: InspectorProps,
  totalCount: number,
  hiddenCount: number,
  showAllAttention: boolean,
): NativeElement[] {
  const { t, handlers } = props;
  if (hiddenCount > 0) {
    return [
      disclosureToggle(t, {
        id: 'needs-show-all',
        variant: 'action',
        tone: 'primary',
        expanded: false,
        label: `+${hiddenCount} more ${hiddenCount === 1 ? 'needs' : 'need'} you · Show all`,
        onToggle: (cx) => handlers.onToggleExpandedList('attention', cx),
      }),
    ];
  }
  if (showAllAttention && totalCount > MAX_ATTENTION_ITEMS) {
    return [
      disclosureToggle(t, {
        id: 'needs-show-less',
        variant: 'action',
        tone: 'primary',
        expanded: true,
        label: `Show top ${MAX_ATTENTION_ITEMS} oldest`,
        onToggle: (cx) => handlers.onToggleExpandedList('attention', cx),
      }),
    ];
  }
  return [];
}
