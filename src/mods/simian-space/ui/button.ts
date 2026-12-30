/**
 * Pressable button primitive with independent closed lookup tables for tone,
 * size, layout, selection, disabled state, and keyboard focus.
 */

import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { svg } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';
import { withTooltip } from './tooltip.ts';

export type ButtonTone = 'default' | 'accent' | 'attention' | 'danger' | 'quiet' | 'ghost';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'toolbar' | 'icon';
export type ButtonLayout = 'auto' | 'fill';
export type ButtonAlign = 'center' | 'start';

export interface ButtonOptions {
  id: string;
  label?: string;
  icon?: string;
  trailingZone?: NativeElement | null;
  tone?: ButtonTone;
  size?: ButtonSize;
  layout?: ButtonLayout;
  align?: ButtonAlign;
  width?: number;
  selected?: boolean;
  disabled?: boolean;
  focused?: boolean;
  tooltip?: string;
  onClick?: (cx: Context) => void;
}

interface ButtonToneStyle {
  bg: ((t: UiTokens) => Color) | null;
  border: (t: UiTokens) => Color;
  text: (t: UiTokens) => Color;
  selectedBg: (t: UiTokens) => Color;
  selectedBorder: (t: UiTokens) => Color;
  selectedText: (t: UiTokens) => Color;
  hoverBg: (t: UiTokens) => Color;
  hoverBorder: (t: UiTokens) => Color;
  hoverText: (t: UiTokens) => Color | null;
  medium: boolean;
}

interface ButtonSizeMetrics {
  width: number | null;
  height: number | null;
  px: number;
  py: number | null;
  gap: number;
  textSize: number;
  iconSize: number;
}

const BUTTON_TONE_TABLE: Readonly<Record<ButtonTone, ButtonToneStyle>> = {
  default: {
    bg: (t) => t.cardBg,
    border: (t) => t.borderStrong,
    text: (t) => t.text,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: (t) => t.cyan,
    hoverText: () => null,
    medium: true,
  },
  accent: {
    bg: (t) => t.cyanFill,
    border: (t) => t.cyan,
    text: (t) => t.cyan,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.cyanFill,
    hoverBorder: (t) => t.cyan,
    hoverText: () => null,
    medium: true,
  },
  attention: {
    bg: (t) => t.blockedFill,
    border: (t) => t.blocked,
    text: (t) => t.blocked,
    selectedBg: (t) => t.blockedFill,
    selectedBorder: (t) => t.blocked,
    selectedText: (t) => t.blocked,
    hoverBg: (t) => t.blockedFill,
    hoverBorder: (t) => t.blocked,
    hoverText: () => null,
    medium: true,
  },
  danger: {
    bg: (t) => t.errorFill,
    border: (t) => t.error,
    text: (t) => t.error,
    selectedBg: (t) => t.errorFill,
    selectedBorder: (t) => t.error,
    selectedText: (t) => t.error,
    hoverBg: (t) => t.errorFill,
    hoverBorder: (t) => t.error,
    hoverText: () => null,
    medium: true,
  },
  quiet: {
    bg: (t) => t.transparent,
    border: (t) => t.hairline,
    text: (t) => t.textMuted,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: (t) => t.borderStrong,
    hoverText: (t) => t.text,
    medium: true,
  },
  ghost: {
    bg: null,
    border: (t) => t.hairline,
    text: (t) => t.text,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: (t) => t.borderStrong,
    hoverText: () => null,
    medium: false,
  },
};

const BUTTON_SIZE_TABLE: Readonly<Record<ButtonSize, ButtonSizeMetrics>> = {
  xs: {
    width: null,
    height: null,
    px: SPACE.s5,
    py: SPACE.s1,
    gap: SPACE.s4,
    textSize: TEXT_SIZE.tag,
    iconSize: ICON_SIZE.xs,
  },
  sm: {
    width: null,
    height: CONTROL.buttonSmH,
    px: SPACE.s8,
    py: null,
    gap: SPACE.s5,
    textSize: TEXT_SIZE.compact,
    iconSize: ICON_SIZE.sm,
  },
  md: {
    width: null,
    height: CONTROL.actionButtonH,
    px: SPACE.s8,
    py: null,
    gap: SPACE.s5,
    textSize: TEXT_SIZE.body,
    iconSize: ICON_SIZE.md,
  },
  toolbar: {
    width: null,
    height: CONTROL.buttonH,
    px: SPACE.s8,
    py: null,
    gap: SPACE.s5,
    textSize: TEXT_SIZE.body,
    iconSize: ICON_SIZE.md,
  },
  icon: {
    width: CONTROL.iconButtonSize,
    height: CONTROL.iconButtonSize,
    px: SPACE.s0,
    py: null,
    gap: SPACE.s0,
    textSize: TEXT_SIZE.body,
    iconSize: ICON_SIZE.md,
  },
};

const BUTTON_LAYOUT_TABLE: Readonly<Record<ButtonLayout, (el: NativeElement) => NativeElement>> = {
  auto: (el) => el.flex_none(),
  fill: (el) => el.flex_1(),
};

/**
 * Domain-free button primitive supporting independent tone, size, layout,
 * selection, disabled state, tooltip, and keyboard focus mark axes.
 */
export function button(t: UiTokens, options: ButtonOptions): NativeElement {
  const tone = options.tone ?? 'default';
  const size = options.size ?? 'md';
  const layout = options.layout ?? 'auto';
  const selected = options.selected === true;
  const disabled = options.disabled === true;
  const toneSpec = BUTTON_TONE_TABLE[tone];
  const sizeSpec = BUTTON_SIZE_TABLE[size];
  const interactive = !disabled && options.onClick !== undefined;

  const bgColor: Color | null = disabled
    ? toneSpec.bg === null
      ? null
      : t.panelBg
    : selected
      ? toneSpec.selectedBg(t)
      : toneSpec.bg !== null
        ? toneSpec.bg(t)
        : null;
  const borderColor = disabled
    ? t.hairline
    : selected
      ? toneSpec.selectedBorder(t)
      : toneSpec.border(t);
  const textColor = disabled ? t.textDim : selected ? toneSpec.selectedText(t) : toneSpec.text(t);

  const el = h_flex().id(options.id);
  BUTTON_LAYOUT_TABLE[layout](el);
  if (options.width !== undefined) {
    el.w(options.width);
  } else if (sizeSpec.width !== null) {
    el.w(sizeSpec.width);
  }
  if (sizeSpec.height !== null) {
    el.h(sizeSpec.height);
  }
  if (sizeSpec.px > SPACE.s0) {
    el.px(sizeSpec.px);
  }
  if (sizeSpec.py !== null) {
    el.py(sizeSpec.py);
  }
  if (sizeSpec.gap > SPACE.s0) {
    el.gap(sizeSpec.gap);
  }
  el.items_center();
  if (options.align !== 'start') {
    el.justify_center();
  }
  if (bgColor !== null) {
    el.bg(bgColor);
  }
  el.border(RULE.hairline).border_color(borderColor).text_size(sizeSpec.textSize);
  if (toneSpec.medium) {
    el.font_medium();
  }
  el.text_color(textColor);

  withTooltip(el, options.tooltip);

  if (interactive) {
    const onClick = options.onClick;
    const hoverBg = selected ? toneSpec.selectedBg(t) : toneSpec.hoverBg(t);
    const hoverBorder = selected ? toneSpec.selectedBorder(t) : toneSpec.hoverBorder(t);
    const hoverText = selected ? null : toneSpec.hoverText(t);
    el.cursor_pointer()
      .hover((s) => {
        s.bg(hoverBg).border_color(hoverBorder);
        if (hoverText !== null) {
          s.text_color(hoverText);
        }
        return s;
      })
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick?.(cx);
      });
  } else if (disabled) {
    el.opacity(OPACITY.disabled);
  }

  if (options.icon !== undefined) {
    el.child(svg(options.icon).size(sizeSpec.iconSize).flex_none().text_color(textColor));
  }
  if (options.label !== undefined && options.label.length > 0) {
    el.child(options.label);
  }
  if (options.trailingZone !== undefined && options.trailingZone !== null) {
    el.child(options.trailingZone);
  }

  return applyKeyboardFocusMark(el, t, options.focused === true, 'button');
}
