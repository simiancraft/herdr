/**
 * Pressable toggle chip primitive with independent closed tables for size,
 * tone, pressed state, optional counter badge, disabled state, and keyboard focus.
 */

import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

type ToggleSize = 'sm' | 'md';
type ToggleTone = 'cyan' | 'attention' | 'neutral';

interface ToggleChipBadge {
  id?: string;
  text: string;
  color: Color;
  fill: Color;
  border: Color;
}

export interface ToggleChipOptions {
  id: string;
  label: string;
  active: boolean;
  size?: ToggleSize;
  tone?: ToggleTone;
  width?: number;
  disabled?: boolean;
  icon?: string | null;
  tooltip?: string;
  badge?: ToggleChipBadge | null;
  compact?: boolean;
  focused?: boolean;
  onClick: (cx: Context) => void;
}

interface ToggleStateColors {
  bg: (t: UiTokens) => Color;
  border: (t: UiTokens) => Color;
  text: (t: UiTokens) => Color;
  applyHover: (st: NativeElement, t: UiTokens) => NativeElement;
}

interface ToggleToneSpec {
  idle: ToggleStateColors;
  pressed: ToggleStateColors;
}

interface ToggleSizeSpec {
  applyBox: (el: NativeElement) => NativeElement;
  iconSize: number;
}

const TOGGLE_SIZE_TABLE: Readonly<Record<ToggleSize, ToggleSizeSpec>> = {
  sm: {
    applyBox: (el) =>
      el.h(CONTROL.buttonSmH).px(SPACE.s8).gap(SPACE.s5).text_size(TEXT_SIZE.compact),
    iconSize: ICON_SIZE.sm,
  },
  md: {
    applyBox: (el) => el.px(SPACE.s10).py(SPACE.s5).gap(SPACE.s5).text_size(TEXT_SIZE.body),
    iconSize: ICON_SIZE.sm,
  },
};

const TOGGLE_TONE_TABLE: Readonly<Record<ToggleTone, ToggleToneSpec>> = {
  cyan: {
    idle: {
      bg: (t) => t.panelBg,
      border: (t) => t.hairline,
      text: (t) => t.textMuted,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
    },
    pressed: {
      bg: (t) => t.cyanFill,
      border: (t) => t.cyan,
      text: (t) => t.cyan,
      applyHover: (st, t) => st.bg(t.cyanFill),
    },
  },
  attention: {
    idle: {
      bg: (t) => t.panelBg,
      border: (t) => t.hairline,
      text: (t) => t.textMuted,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.blocked).text_color(t.text),
    },
    pressed: {
      bg: (t) => t.blockedFill,
      border: (t) => t.blocked,
      text: (t) => t.blocked,
      applyHover: (st, t) => st.bg(t.blockedFill),
    },
  },
  neutral: {
    idle: {
      bg: (t) => t.panelBg,
      border: (t) => t.hairline,
      text: (t) => t.textDim,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
    },
    pressed: {
      bg: (t) => t.cardBg,
      border: (t) => t.borderStrong,
      text: (t) => t.text,
      applyHover: (st, t) => st.bg(t.hoverBg),
    },
  },
};

/**
 * Pressable toggle chip used for scan modes, event filters, branch tabs, and option selectors.
 */
export function toggleChip(t: UiTokens, options: ToggleChipOptions): NativeElement {
  const size: ToggleSize = options.size ?? (options.compact === true ? 'sm' : 'md');
  const tone: ToggleTone = options.tone ?? 'cyan';
  const disabled = options.disabled === true;
  const icon = options.icon ?? null;
  const badge = options.badge ?? null;

  const sizeSpec = TOGGLE_SIZE_TABLE[size];
  const toneSpec = TOGGLE_TONE_TABLE[tone];
  const stateColors = options.active ? toneSpec.pressed : toneSpec.idle;

  const bgColor = disabled ? t.panelBg : stateColors.bg(t);
  const borderColor = disabled ? t.hairline : stateColors.border(t);
  const textColor = disabled ? t.textDim : stateColors.text(t);

  const pill = h_flex().id(options.id);
  sizeSpec.applyBox(pill);
  if (options.width !== undefined) {
    pill.w(options.width).justify_center();
  }
  pill
    .items_center()
    .bg(bgColor)
    .border(RULE.hairline)
    .border_color(borderColor)
    .font_medium()
    .text_color(textColor);

  if (!disabled) {
    pill.cursor_pointer();
  }

  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    pill.tooltip(options.tooltip);
  }

  if (!disabled) {
    pill
      .hover((st) => stateColors.applyHover(st, t))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        options.onClick(cx);
      });
  } else {
    pill.opacity(OPACITY.disabled);
  }

  if (icon !== null) {
    pill.child(svg(icon).size(sizeSpec.iconSize).flex_none().text_color(textColor));
  }
  pill.child(options.label);

  if (badge !== null) {
    const badgeEl = div()
      .px(SPACE.s5)
      .py(SPACE.s1)
      .bg(badge.fill)
      .border(RULE.hairline)
      .border_color(badge.border)
      .text_size(TEXT_SIZE.tag)
      .font_semibold()
      .text_color(badge.color)
      .child(badge.text);
    if (badge.id !== undefined) {
      badgeEl.id(badge.id);
    }
    pill.child(badgeEl);
  }

  return applyKeyboardFocusMark(pill, t, options.focused === true, 'button');
}
