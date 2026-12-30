import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { blockedKindBadge } from '../../marks/request-kind-badge.ts';
import { actionTooltip } from '../../model/actions.ts';
import { ICONS } from '../../model/assets.ts';
import { bodyLabel, describeBodyLocation } from '../../model/format/agent.ts';
import { UNAVAILABLE_LAST_KNOWN_LABEL } from '../../model/format/fleet.ts';
import { formatRequestDirectory } from '../../model/format/path.ts';
import { formatReportedRequest } from '../../model/format/request.ts';
import { formatAgeLabel } from '../../model/format/time.ts';
import { MAX_ATTENTION_ITEMS } from '../../model/nav/state.ts';
import { isHostUnavailable } from '../../model/select/availability.ts';
import type { AttentionItem } from '../../model/types.ts';
import { actionButton } from '../../ui/action-button.ts';
import { tailLine } from '../../ui/tail-line.ts';
import type { InspectorProps } from './layout.ts';
import { inspectorFrame } from './layout.ts';

const ATTENTION_CARD_PAD = 11;
const ATTENTION_CARD_BORDER_L = 2;
const ATTENTION_DIR_FONT_PX = 11.5;

export function renderAttentionInspector(
  props: InspectorProps,
  items: readonly AttentionItem[],
): NativeElement {
  const { t, index, nowMs, expandedLists, handlers } = props;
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
          const assist = props.attentionAssistFor(planet !== undefined);
          const unavailable = isHostUnavailable(item, index);
          const requestDir = formatRequestDirectory(planet?.cwd ?? null);
          return v_flex()
            .id(`needs-item-${item.id}`)
            .p(ATTENTION_CARD_PAD)
            .gap(7)
            .bg(t.cardBg)
            .border_l(ATTENTION_CARD_BORDER_L)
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
                      item.blockedKind !== null
                        ? badgeEl.child(blockedKindBadge(t, item.blockedKind))
                        : badgeEl,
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
              (() => {
                const loc = describeBodyLocation(item, index.systemById.get(item.systemId) ?? null);
                const metaLine = `${loc.placedSystemLabel}${item.parentName ? ` · parent: ${item.parentName}` : ''}${loc.separateHostMachine !== null ? ` · host: ${loc.separateHostMachine}` : ''} · ${item.address}`;
                return div().text_size(11.5).text_color(t.textDim).child(metaLine);
              })(),
            )
            .when(unavailable, (el) =>
              el.child(
                div()
                  .text_size(11.5)
                  .font_medium()
                  .text_color(t.textMuted)
                  .child(UNAVAILABLE_LAST_KNOWN_LABEL),
              ),
            )
            .child(
              (() => {
                const req = formatReportedRequest(item.requestSummary);
                return div()
                  .text_size(13.5)
                  .text_color(req.known ? t.text : t.textMuted)
                  .child(req.text);
              })(),
            )
            .when(requestDir !== null, (el) =>
              el.child(
                tailLine(t, requestDir ?? '', {
                  id: `needs-dir-${item.id}`,
                  tooltip: planet?.cwd ?? '',
                  size: ATTENTION_DIR_FONT_PX,
                  color: t.textDim,
                }),
              ),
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
                    disabled: !assist.available,
                    tooltip: actionTooltip(assist),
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

  return inspectorFrame(props, `Needs you (${items.length})`, 'Oldest agent requests first', body);
}
