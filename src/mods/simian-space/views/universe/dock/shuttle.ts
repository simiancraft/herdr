import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { formatAgeLabel } from '../../../model/format/time.ts';
import type { ExchangeItem } from '../../../model/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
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
  return h_flex()
    .id(`shuttle-${ex.id}`)
    .px(SPACE.s8)
    .py(SPACE.s3)
    .items_center()
    .gap(SPACE.s6)
    .bg(selected || emphasized ? t.cyanFill : t.panelBg)
    .border(RULE.hairline)
    .border_color(selected || emphasized ? t.cyan : t.hairline)
    .cursor_pointer()
    .tooltip(`${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`)
    .hover((s) => s.border_color(t.cyan))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onSelectExchange(ex.id, cx);
    })
    .child(
      div()
        .text_size(TEXT_SIZE.caption)
        .text_color(t.cyanMuted)
        .child(`${ex.fromLabel} -> ${ex.toLabel}`),
    )
    .child(
      div().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs)),
    );
}

function renderInlineShuttleLink(
  props: ShuttleLinkBaseProps & { direction: ShuttleLinkDirection },
): NativeElement {
  const { t, exchange: ex, selected, emphasized, nowMs, handlers } = props;
  const reverse = props.direction === 'reverse';
  return v_flex()
    .id(`shuttle-${ex.id}`)
    .px(SPACE.s6)
    .py(SPACE.s4)
    .items_center()
    .gap(SPACE.s2)
    .bg(selected || emphasized ? t.cyanFill : t.panelBg)
    .border(RULE.hairline)
    .border_color(selected || emphasized ? t.cyan : t.hairline)
    .cursor_pointer()
    .tooltip(`${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`)
    .hover((s) => s.border_color(t.cyan))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onSelectExchange(ex.id, cx);
    })
    .child(
      div()
        .text_size(TEXT_SIZE.lead)
        .text_color(t.cyanMuted)
        .child(reverse ? '◁ · ·' : '· · ▷'),
    )
    .child(
      div().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs)),
    );
}
