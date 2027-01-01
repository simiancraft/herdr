import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatAgeLabel } from '../../../model/format/time.ts';
import type { ExchangeItem } from '../../../model/types.ts';
import { card } from '../../../ui/card.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { UniverseViewHandlers } from '../types.ts';

type ShuttleLinkDirection = 'forward' | 'reverse';

interface ShuttleLinkProps {
  t: UiTokens;
  exchange: ExchangeItem;
  selected: boolean;
  emphasized: boolean;
  nowMs: number;
  handlers: UniverseViewHandlers;
  direction: ShuttleLinkDirection;
}

/** Renders an interactive exchange shuttle chip that stands between two planets. */
export function renderShuttleLink(props: ShuttleLinkProps): NativeElement {
  const { t, exchange: ex, selected, emphasized, nowMs, handlers } = props;
  const reverse = props.direction === 'reverse';
  const trail = div().font_family(HEADING_FONT).text_size(TEXT_SIZE.lead).child('· ·');
  const head = svg(reverse ? ICONS.chevronLeft : ICONS.chevronRight)
    .size(ICON_SIZE.sm)
    .flex_none()
    .text_color(t.cyanMuted);
  return card(t, {
    id: `shuttle-${ex.id}`,
    layout: 'stack',
    surface: 'outline',
    fullWidth: false,
    padding: 'badge',
    gap: 'xxs',
    align: 'center',
    selected: selected || emphasized,
    tooltip: `${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`,
    onClick: (cx) => handlers.onSelectExchange(ex.id, cx),
    itemZones: [
      h_flex()
        .items_center()
        .gap(SPACE.s2)
        .text_color(t.cyanMuted)
        .children(reverse ? [head, trail] : [trail, head]),
      div().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs)),
    ],
  });
}
