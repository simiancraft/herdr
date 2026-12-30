import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import type { UiTokens } from '../theme.ts';
import { applyKeyboardFocusMark } from './focus.ts';

/**
 * Fixed-slot square action button that never shifts under the pointer.
 * Supports optional leading SVG icon mask (unifying text and icon action buttons).
 */
export function actionButton(
  t: UiTokens,
  options: {
    id: string;
    label: string;
    icon?: string;
    active?: boolean;
    danger?: boolean;
    disabled?: boolean;
    tooltip?: string;
    onClick: (cx: Context) => void;
  },
): NativeElement {
  const hasIcon = options.icon !== undefined;
  const disabled = options.disabled ?? false;
  const active = options.active ?? false;
  const danger = options.danger ?? false;
  const borderColor = disabled
    ? t.hairline
    : active
      ? t.cyan
      : danger
        ? t.blocked
        : hasIcon
          ? t.hairline
          : t.borderStrong;
  const textColor = disabled ? t.textDim : active ? t.cyan : danger ? t.blocked : t.text;
  const bgColor = disabled
    ? t.panelBg
    : active
      ? t.cyanFill
      : danger && hasIcon
        ? t.blockedFill
        : t.cardBg;

  return h_flex()
    .id(options.id)
    .flex_1()
    .h(hasIcon ? 32 : 30)
    .px(hasIcon ? 6 : 8)
    .gap(5)
    .items_center()
    .justify_center()
    .bg(bgColor)
    .border(1)
    .border_color(borderColor)
    .text_size(12)
    .font_medium()
    .text_color(textColor)
    .when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? ''))
    .when(!disabled, (el) =>
      el
        .cursor_pointer()
        .hover((s) =>
          active
            ? s.bg(t.cyanFill)
            : danger
              ? s.bg(hasIcon ? t.blockedFill : t.hoverBg).border_color(t.blocked)
              : s.bg(t.hoverBg).border_color(hasIcon ? t.borderStrong : t.cyan),
        )
        .on_click((_e, cx) => {
          cx.stop_propagation();
          options.onClick(cx);
        }),
    )
    .when(disabled, (el) => el.opacity(hasIcon ? 0.45 : 0.55))
    .when(hasIcon, (el) =>
      options.icon !== undefined
        ? el.child(svg(options.icon).size(15).flex_none().text_color(textColor))
        : el,
    )
    .child(options.label);
}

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
