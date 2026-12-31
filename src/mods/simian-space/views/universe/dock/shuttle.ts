import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { formatAgeLabel } from '../../../model/format/time.ts';
import type { ExchangeItem } from '../../../model/types.ts';
import { card } from '../../../ui/card.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { TEXT_SIZE } from '../../../ui/tokens.ts';
import type { UniverseViewHandlers } from '../types.ts';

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

/** Renders an interactive exchange shuttle chip in either strip or inline peer-gap form. */
export function renderShuttleLink(props: ShuttleLinkProps): NativeElement {
  if (props.variant === 'strip') {
    return renderStripShuttleLink(props);
  }
  return renderInlineShuttleLink(props);
}

function renderStripShuttleLink(props: ShuttleLinkBaseProps): NativeElement {
  const { t, exchange: ex, selected, emphasized, nowMs, handlers } = props;
  return card(t, {
    id: `shuttle-${ex.id}`,
    layout: 'inline',
    surface: 'outline',
    padding: 'chip',
    gap: 'sm',
    align: 'center',
    selected: selected || emphasized,
    tooltip: `${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`,
    onClick: (cx) => handlers.onSelectExchange(ex.id, cx),
    itemZones: [
      div()
        .text_size(TEXT_SIZE.caption)
        .text_color(t.cyanMuted)
        .child(`${ex.fromLabel} -> ${ex.toLabel}`),
      div().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs)),
    ],
  });
}

function renderInlineShuttleLink(
  props: ShuttleLinkBaseProps & { direction: ShuttleLinkDirection },
): NativeElement {
  const { t, exchange: ex, selected, emphasized, nowMs, handlers } = props;
  const reverse = props.direction === 'reverse';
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
      div()
        .font_family(HEADING_FONT)
        .text_size(TEXT_SIZE.lead)
        .text_color(t.cyanMuted)
        .child(reverse ? '◁ · ·' : '· · ▷'),
      div().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs)),
    ],
  });
}
