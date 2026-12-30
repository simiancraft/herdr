import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatAgeAgo } from '../../model/format/time.ts';
import type { Factory, Station } from '../../model/types.ts';
import type { InspectorProps } from './layout.ts';
import { inspectorFrame } from './layout.ts';

export function renderDecisionsInspector(
  props: InspectorProps,
  factory: Factory,
  stations: readonly Station[],
): NativeElement {
  const { t, nowMs, handlers } = props;

  const body: NativeElement[] = [
    div()
      .text_size(12.5)
      .text_color(t.textMuted)
      .child(
        'Each decision station and its recorded card count. Parked items and live agent alerts are tracked separately.',
      ),
    ...(stations.length > 0
      ? stations.map((st) => {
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
            .p(11)
            .gap(6)
            .bg(t.cardBg)
            .border_l(2)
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
                .gap(8)
                .child(
                  div()
                    .min_w(0)
                    .text_size(13.5)
                    .font_semibold()
                    .text_color(isUnavailable ? t.textDim : t.text)
                    .truncate()
                    .child(`${st.code} · ${st.label}`),
                )
                .child(
                  div()
                    .flex_none()
                    .text_size(12)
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
                .gap(8)
                .child(
                  div().min_w(0).text_size(11.5).text_color(t.textDim).truncate().child(detailText),
                )
                .child(
                  div()
                    .flex_none()
                    .text_size(11.5)
                    .text_color(isUnavailable ? t.textDim : t.link)
                    .child(isUnavailable ? 'Details' : 'Open'),
                ),
            );
        })
      : [
          div()
            .py(14)
            .text_size(13)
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
