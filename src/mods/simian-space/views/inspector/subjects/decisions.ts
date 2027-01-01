import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ICONS } from '../../../model/assets.ts';
import { stationCountLabel } from '../../../model/factory/totals.ts';
import { formatAgeAgo } from '../../../model/format/time.ts';
import type { Factory, Station } from '../../../model/types.ts';
import { card } from '../../../ui/card.ts';
import { emptyState } from '../../../ui/empty.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { inspectorFrame } from '../parts/inspector-header.ts';
import { openWord } from '../parts/open-word.ts';
import type { InspectorProps } from '../types.ts';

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
        'Only open cards need a decision. Parked items and live agent alerts are tracked separately.',
      ),
    ...(stations.length > 0
      ? stations.map((st) => renderDecisionStationCard(props, factory, st))
      : [
          emptyState(t, {
            variant: 'inline',
            tone: 'dim',
            size: 'lead',
            paddingY: SPACE.s14,
            title: 'No decision stations are defined on this board.',
          }),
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
      : stationCountLabel(st, factory.cards);
  const oldestAgo = formatAgeAgo(st.oldestPlacedAtMs, nowMs);
  const detailText = isUnavailable
    ? 'Defined in blueprint; absent on this board'
    : count === 0
      ? 'No cards currently recorded here'
      : oldestAgo !== null
        ? `Oldest placed ${oldestAgo}`
        : 'Placement time unknown';

  const topRow = h_flex()
    .w_full()
    .justify_between()
    .gap(SPACE.s8)
    .child(
      div()
        .min_w(SPACE.s0)
        .font_family(HEADING_FONT)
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
    );

  const bottomRow = h_flex()
    .w_full()
    .justify_between()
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
      isUnavailable
        ? div().flex_none().text_size(TEXT_SIZE.compact).text_color(t.textDim).child('Details')
        : openWord(ICONS.station, t.link, TEXT_SIZE.compact),
    );

  return card(t, {
    id: `decisions-station-${st.id}`,
    surface: 'card',
    tone: !isUnavailable && count > 0 ? 'amber' : 'neutral',
    accentBar: true,
    padding: 'inset',
    gap: 'sm',
    fullWidth: false,
    onClick: (cx) => handlers.onFollowStationExit(factory.id, st.id, cx),
    itemZones: [topRow, bottomRow],
  });
}
