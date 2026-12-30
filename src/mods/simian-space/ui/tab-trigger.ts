/**
 * Domain-free tab trigger primitive covering both horizontal branch tabs and
 * stacked navigation rail tabs via independent closed lookup tables.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';
import { withTooltip } from './tooltip.ts';

export type TabSize = 'sm' | 'md';
export type TabOrientation = 'horizontal' | 'stacked';
export type TabTone = 'accent' | 'neutral';
export type TabRole = 'tab' | 'button';

export interface TabTriggerOptions {
  id: string;
  label: string;
  icon?: string | null;
  badgeZone?: NativeElement | null;
  selected: boolean;
  disabled?: boolean;
  focused?: boolean;
  size?: TabSize;
  orientation?: TabOrientation;
  tone?: TabTone;
  role?: TabRole;
  tooltip?: string;
  onSelect: (cx: Context) => void;
}

interface HorizontalTabMetrics {
  applyBox: (el: NativeElement) => NativeElement;
  iconSize: number;
}

interface StackedTabMetrics {
  py: number;
  px: number;
  gap: number;
  iconSize: number;
  labelSize: number;
}

interface TabToneColors {
  selectedBg: (t: UiTokens) => Color;
  selectedBorder: (t: UiTokens) => Color;
  selectedText: (t: UiTokens) => Color;
  idleBg: (t: UiTokens) => Color;
  idleBorder: (t: UiTokens) => Color;
  idleText: (t: UiTokens) => Color;
  stackedIdleText: (t: UiTokens) => Color;
  stackedIdleIcon: (t: UiTokens) => Color;
}

const HORIZONTAL_SIZE_TABLE: Readonly<Record<TabSize, HorizontalTabMetrics>> = {
  sm: {
    applyBox: (el) =>
      el.h(CONTROL.buttonSmH).px(SPACE.s8).gap(SPACE.s5).text_size(TEXT_SIZE.compact),
    iconSize: ICON_SIZE.sm,
  },
  md: {
    applyBox: (el) =>
      el.h(CONTROL.actionButtonH).px(SPACE.s10).gap(SPACE.s6).text_size(TEXT_SIZE.body),
    iconSize: ICON_SIZE.md,
  },
};

const STACKED_SIZE_TABLE: Readonly<Record<TabSize, StackedTabMetrics>> = {
  sm: {
    py: SPACE.s4,
    px: SPACE.s2,
    gap: SPACE.s3,
    iconSize: ICON_SIZE.lg,
    labelSize: TEXT_SIZE.tag,
  },
  md: {
    py: SPACE.s6,
    px: SPACE.s2,
    gap: SPACE.s3,
    iconSize: ICON_SIZE.xl,
    labelSize: TEXT_SIZE.tag,
  },
};

const TAB_TONE_TABLE: Readonly<Record<TabTone, TabToneColors>> = {
  accent: {
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    idleBg: (t) => t.panelBg,
    idleBorder: (t) => t.hairline,
    idleText: (t) => t.textMuted,
    stackedIdleText: (t) => t.textDim,
    stackedIdleIcon: (t) => t.textMuted,
  },
  neutral: {
    selectedBg: (t) => t.cardBg,
    selectedBorder: (t) => t.borderStrong,
    selectedText: (t) => t.text,
    idleBg: (t) => t.panelBg,
    idleBorder: (t) => t.hairline,
    idleText: (t) => t.textMuted,
    stackedIdleText: (t) => t.textDim,
    stackedIdleIcon: (t) => t.textMuted,
  },
};

/**
 * Single selectable tab trigger built on `h_flex` (horizontal) or `v_flex` (stacked).
 * Stops click propagation when active and attaches the keyboard focus mark when focused.
 */
export function tabTrigger(t: UiTokens, options: TabTriggerOptions): NativeElement {
  const size = options.size ?? 'md';
  const orientation = options.orientation ?? 'horizontal';
  const tone = options.tone ?? 'accent';
  const ariaRole = options.role ?? 'tab';
  const disabled = options.disabled === true;
  const icon = options.icon ?? null;
  const badgeZone = options.badgeZone ?? null;
  const toneSpec = TAB_TONE_TABLE[tone];

  if (orientation === 'stacked') {
    const metrics = STACKED_SIZE_TABLE[size];
    const iconColor = disabled
      ? t.textDim
      : options.selected
        ? toneSpec.selectedText(t)
        : toneSpec.stackedIdleIcon(t);
    const labelColor = disabled
      ? t.textDim
      : options.selected
        ? toneSpec.selectedText(t)
        : toneSpec.stackedIdleText(t);

    const el = v_flex()
      .id(options.id)
      .flex_1()
      .min_w(0)
      .py(metrics.py)
      .px(metrics.px)
      .items_center()
      .gap(metrics.gap);

    if (options.selected && !disabled) {
      el.bg(toneSpec.selectedBg(t))
        .border_b(RULE.hairline)
        .border_color(toneSpec.selectedBorder(t));
    } else {
      el.border(RULE.hairline).border_color(t.transparent);
    }

    if (!disabled) {
      el.cursor_pointer();
    }
    withTooltip(el, options.tooltip);

    if (!disabled) {
      el.hover((s) => (options.selected ? s.bg(toneSpec.selectedBg(t)) : s.bg(t.hoverBg))).on_click(
        (_e, cx) => {
          cx.stop_propagation();
          options.onSelect(cx);
        },
      );
    } else {
      el.opacity(OPACITY.disabled);
    }

    if (icon !== null) {
      el.child(svg(icon).size(metrics.iconSize).flex_none().text_color(iconColor));
    }
    el.child(
      div().text_size(metrics.labelSize).font_medium().text_color(labelColor).child(options.label),
    );
    if (badgeZone !== null) {
      el.child(badgeZone);
    }

    return applyKeyboardFocusMark(el, t, options.focused === true, ariaRole);
  }

  const metrics = HORIZONTAL_SIZE_TABLE[size];
  const bgColor = disabled
    ? t.panelBg
    : options.selected
      ? toneSpec.selectedBg(t)
      : toneSpec.idleBg(t);
  const borderColor = disabled
    ? t.hairline
    : options.selected
      ? toneSpec.selectedBorder(t)
      : toneSpec.idleBorder(t);
  const textColor = disabled
    ? t.textDim
    : options.selected
      ? toneSpec.selectedText(t)
      : toneSpec.idleText(t);

  const el = h_flex().id(options.id);
  metrics.applyBox(el);
  el.items_center()
    .bg(bgColor)
    .border(RULE.hairline)
    .border_color(borderColor)
    .font_medium()
    .text_color(textColor);

  withTooltip(el, options.tooltip);

  if (!disabled) {
    el.cursor_pointer()
      .hover((s) =>
        options.selected
          ? s.bg(toneSpec.selectedBg(t))
          : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
      )
      .on_click((_e, cx) => {
        cx.stop_propagation();
        options.onSelect(cx);
      });
  } else {
    el.opacity(OPACITY.disabled);
  }

  if (icon !== null) {
    el.child(svg(icon).size(metrics.iconSize).flex_none().text_color(textColor));
  }
  el.child(options.label);
  if (badgeZone !== null) {
    el.child(badgeZone);
  }

  return applyKeyboardFocusMark(el, t, options.focused === true, ariaRole);
}
