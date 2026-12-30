import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';

/** Toggle / filter chip pill (used for scan modes, event filters, and branch tabs). */
export function toggleChip(
  t: UiTokens,
  options: {
    id: string;
    label: string;
    active: boolean;
    icon?: string | null;
    tooltip?: string;
    badge?: {
      id?: string;
      text: string;
      color: Color;
      fill: Color;
      border: Color;
    } | null;
    compact?: boolean;
    focused?: boolean;
    onClick: (cx: Context) => void;
  },
): NativeElement {
  const { active, compact = false } = options;
  const icon = options.icon ?? null;
  const badge = options.badge ?? null;
  const chip = h_flex()
    .id(options.id)
    .when(compact, (el) => el.h(26).px(8).gap(5).text_size(11.5))
    .when(!compact, (el) => el.px(10).py(5).gap(5).text_size(12))
    .items_center()
    .bg(active ? t.cyanFill : t.panelBg)
    .border(1)
    .border_color(active ? t.cyan : t.hairline)
    .font_medium()
    .text_color(active ? t.cyan : t.textMuted)
    .cursor_pointer()
    .when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? ''))
    .hover((st) =>
      active ? st.bg(t.cyanFill) : st.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
    )
    .on_click((_e, cx) => {
      cx.stop_propagation();
      options.onClick(cx);
    })
    .when(icon !== null, (el) =>
      icon !== null
        ? el.child(
            svg(icon)
              .size(14)
              .flex_none()
              .text_color(active ? t.cyan : t.textMuted),
          )
        : el,
    )
    .child(options.label);
  if (badge !== null) {
    const badgeEl = div()
      .px(5)
      .py(1)
      .bg(badge.fill)
      .border(1)
      .border_color(badge.border)
      .text_size(10.5)
      .font_semibold()
      .text_color(badge.color)
      .child(badge.text);
    if (badge.id !== undefined) {
      badgeEl.id(badge.id);
    }
    chip.child(badgeEl);
  }
  return applyKeyboardFocusMark(chip, t, options.focused === true, 'button');
}
