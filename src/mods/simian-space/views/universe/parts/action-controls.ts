import { h_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { formatAttentionBadge } from '../../../model/format/fleet.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

/** Compact attention counter badge used on machine and system cards. */
export function requestMark(
  t: UiTokens,
  count: number,
  unavailable = false,
  options?: { id?: string; tooltip?: string | null },
): NativeElement {
  const label = formatAttentionBadge(count, unavailable);
  const el = div()
    .bg(t.blockedFill)
    .px(SPACE.s7)
    .py(SPACE.s3)
    .text_size(TEXT_SIZE.body)
    .text_color(t.blocked)
    .child(label ?? '');
  if (options?.id !== undefined) el.id(options.id);
  if (options?.tooltip !== null && options?.tooltip !== undefined) {
    el.tooltip(options.tooltip);
  }
  return el;
}

/** Non-bubbling focus-icon button that drills into a machine or system card. */
export function drillButton(
  t: UiTokens,
  id: string,
  what: string,
  action: (cx: Context) => void,
): NativeElement {
  return h_flex()
    .id(id)
    .items_center()
    .justify_center()
    .py(SPACE.s5)
    .px(SPACE.s9)
    .gap(SPACE.s6)
    .cursor_pointer()
    .text_color(t.text)
    .hover((s) => s.bg(t.cyanFill).text_color(t.cyan))
    .on_click((_, cx) => {
      cx.stop_propagation();
      action(cx);
    })
    .child(svg(ICONS.focus).size(ICON_SIZE.lg))
    .child(div().text_size(TEXT_SIZE.lead).child(what));
}
