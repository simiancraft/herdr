import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatAgeAgo } from '../../../model/format/time.ts';
import type { Factory, Station } from '../../../model/types.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../layout.ts';
import { inspectorFrame } from '../layout.ts';

export function renderDecisionsInspector(
  props: InspectorProps,
  factory: Factory,
  stations: readonly Station[],
): NativeElement {
  const { t } = props;

  const body: NativeElement[] = [
    div()
      .text_size(TEXT_SIZE.bodyLg)
      .text_color(t.textMuted)
      .child(
        'Each decision station and its recorded card count. Parked items and live agent alerts are tracked separately.',
      ),
    ...(stations.length > 0
      ? stations.map((st) => renderDecisionStationCard(props, factory, st))
      : [
          div()
            .py(SPACE.s14)
            .text_size(TEXT_SIZE.lead)
            .text_color(t.textDim)
            .child('No decision stations are defined on this board.'),
        ]),
  ];

  return inspectorFrame(
    props,
    `Factory Decisions (${factory.decisionCount})`,
    `${factory.name} · Excludes Parked`,
    body,
  );
}

function renderDecisionStationCard(
  props: InspectorProps,
  factory: Factory,
  st: Station,
): NativeElement {
  const { t, nowMs, handlers } = props;
  const isUnavailable = st.presence === 'blueprint-only';
  const count = st.cardIds.length;
  const countLabel = isUnavailable
    ? 'Unavailable'
    : count === 0
      ? 'Empty'
      : `${count} ${count === 1 ? 'card' : 'cards'}`;
  const oldestAgo = formatAgeAgo(st.oldestPlacedAtMs, nowMs);
  const detailText = isUnavailable
    ? 'Defined in blueprint; absent on this board'
    : count === 0
      ? 'No cards currently recorded here'
      : oldestAgo !== null
        ? `Oldest placed ${oldestAgo}`
        : 'Placement time unknown';

  return v_flex()
    .id(`decisions-station-${st.id}`)
    .p(SPACE.s11)
    .gap(SPACE.s6)
    .bg(t.cardBg)
    .border_l(RULE.accent)
    .border_color(!isUnavailable && count > 0 ? t.decision : t.hairline)
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onFollowStationExit(factory.id, st.id, cx);
    })
    .child(
      h_flex()
        .w_full()
        .justify_between()
        .items_center()
        .gap(SPACE.s8)
        .child(
          div()
            .min_w(SPACE.s0)
            .text_size(TEXT_SIZE.leadLg)
            .font_semibold()
            .text_color(isUnavailable ? t.textDim : t.text)
            .truncate()
            .child(`${st.code} · ${st.label}`),
        )
        .child(
          div()
            .flex_none()
            .text_size(TEXT_SIZE.body)
            .font_semibold()
            .text_color(!isUnavailable && count > 0 ? t.decision : t.textDim)
            .child(countLabel),
        ),
    )
    .child(
      h_flex()
        .w_full()
        .justify_between()
        .items_center()
        .gap(SPACE.s8)
        .child(
          div()
            .min_w(SPACE.s0)
            .text_size(TEXT_SIZE.compact)
            .text_color(t.textDim)
            .truncate()
            .child(detailText),
        )
        .child(
          div()
            .flex_none()
            .text_size(TEXT_SIZE.compact)
            .text_color(isUnavailable ? t.textDim : t.link)
            .child(isUnavailable ? 'Details' : 'Open'),
        ),
    );
}
