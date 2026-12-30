/**
 * Domain-free tab bar primitive rendering selectable triggers in a single row or
 * two-column grid via independent closed lookup tables.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type TabSize = 'sm' | 'md';
export type TabOrientation = 'horizontal' | 'stacked';
export type TabTone = 'accent' | 'neutral';
export type TabRole = 'tab' | 'button';

export interface TabItem {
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

export interface TabsOptions {
  id?: string;
  items: readonly TabItem[];
  gap?: number;
  wrap?: boolean;
  columns?: 'auto' | 2;
  fullWidth?: boolean;
  alignCenter?: boolean;
  role?: 'tab_list' | null;
  tooltip?: string;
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
 * Renders a tab strip or two-column tab grid from declarative tab item descriptors.
 * In two-column mode, a lone trailing odd item mounts directly on the grid without an extra row wrapper.
 */
export function tabs(t: UiTokens, options: TabsOptions): NativeElement {
  const gap = options.gap ?? SPACE.s6;
  const fullWidth = options.fullWidth !== false;
  const triggers = options.items.map((item) => renderTabItem(t, item));

  if (options.columns === 2) {
    const grid = v_flex();
    if (options.role !== null) grid.role(options.role ?? 'tab_list');
    if (options.id !== undefined) grid.id(options.id);
    if (fullWidth) grid.w_full();
    grid.gap(gap);
    if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
      grid.tooltip(options.tooltip);
    }

    for (let i = 0; i < triggers.length; i += 2) {
      const slice = triggers.slice(i, i + 2);
      if (slice.length === 1) {
        const lone = slice[0];
        if (lone !== undefined) grid.child(lone);
        continue;
      }
      const row = h_flex();
      if (fullWidth) row.w_full();
      row.gap(gap);
      row.children(slice);
      grid.child(row);
    }
    return grid;
  }

  const row = h_flex();
  if (options.role !== null) row.role(options.role ?? 'tab_list');
  if (options.id !== undefined) row.id(options.id);
  if (fullWidth) row.w_full();
  if (options.alignCenter !== false) row.items_center();
  row.gap(gap);
  if (options.wrap === true) row.flex_wrap();
  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    row.tooltip(options.tooltip);
  }
  row.children(triggers);
  return row;
}

function renderTabItem(t: UiTokens, item: TabItem): NativeElement {
  if (item.orientation === 'stacked') {
    return renderStackedTab(t, item);
  }
  return renderHorizontalTab(t, item);
}

function renderStackedTab(t: UiTokens, item: TabItem): NativeElement {
  const size = item.size ?? 'md';
  const tone = item.tone ?? 'accent';
  const ariaRole = item.role ?? 'tab';
  const disabled = item.disabled === true;
  const icon = item.icon ?? null;
  const badgeZone = item.badgeZone ?? null;
  const toneSpec = TAB_TONE_TABLE[tone];
  const metrics = STACKED_SIZE_TABLE[size];

  const iconColor = disabled
    ? t.textDim
    : item.selected
      ? toneSpec.selectedText(t)
      : toneSpec.stackedIdleIcon(t);
  const labelColor = disabled
    ? t.textDim
    : item.selected
      ? toneSpec.selectedText(t)
      : toneSpec.stackedIdleText(t);

  const el = v_flex()
    .id(item.id)
    .flex_1()
    .min_w(SPACE.s0)
    .py(metrics.py)
    .px(metrics.px)
    .items_center()
    .gap(metrics.gap);

  if (item.selected && !disabled) {
    el.bg(toneSpec.selectedBg(t)).border_b(RULE.hairline).border_color(toneSpec.selectedBorder(t));
  } else {
    el.border(RULE.hairline).border_color(t.transparent);
  }

  if (!disabled) el.cursor_pointer();
  if (item.tooltip !== undefined && item.tooltip.trim().length > 0) {
    el.tooltip(item.tooltip);
  }

  if (!disabled) {
    el.hover((s) => (item.selected ? s.bg(toneSpec.selectedBg(t)) : s.bg(t.hoverBg))).on_click(
      (_e, cx) => {
        cx.stop_propagation();
        item.onSelect(cx);
      },
    );
  } else {
    el.opacity(OPACITY.disabled);
  }

  if (icon !== null) {
    el.child(svg(icon).size(metrics.iconSize).flex_none().text_color(iconColor));
  }
  el.child(
    div().text_size(metrics.labelSize).font_medium().text_color(labelColor).child(item.label),
  );
  if (badgeZone !== null) el.child(badgeZone);

  return applyKeyboardFocusMark(el, t, item.focused === true, ariaRole);
}

function renderHorizontalTab(t: UiTokens, item: TabItem): NativeElement {
  const size = item.size ?? 'md';
  const tone = item.tone ?? 'accent';
  const ariaRole = item.role ?? 'tab';
  const disabled = item.disabled === true;
  const icon = item.icon ?? null;
  const badgeZone = item.badgeZone ?? null;
  const toneSpec = TAB_TONE_TABLE[tone];
  const metrics = HORIZONTAL_SIZE_TABLE[size];

  const bgColor = disabled
    ? t.panelBg
    : item.selected
      ? toneSpec.selectedBg(t)
      : toneSpec.idleBg(t);
  const borderColor = disabled
    ? t.hairline
    : item.selected
      ? toneSpec.selectedBorder(t)
      : toneSpec.idleBorder(t);
  const textColor = disabled
    ? t.textDim
    : item.selected
      ? toneSpec.selectedText(t)
      : toneSpec.idleText(t);

  const el = h_flex().id(item.id);
  metrics.applyBox(el);
  el.items_center()
    .bg(bgColor)
    .border(RULE.hairline)
    .border_color(borderColor)
    .font_medium()
    .text_color(textColor);

  if (item.tooltip !== undefined && item.tooltip.trim().length > 0) {
    el.tooltip(item.tooltip);
  }

  if (!disabled) {
    el.cursor_pointer()
      .hover((s) =>
        item.selected
          ? s.bg(toneSpec.selectedBg(t))
          : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
      )
      .on_click((_e, cx) => {
        cx.stop_propagation();
        item.onSelect(cx);
      });
  } else {
    el.opacity(OPACITY.disabled);
  }

  if (icon !== null) {
    el.child(svg(icon).size(metrics.iconSize).flex_none().text_color(textColor));
  }
  el.child(item.label);
  if (badgeZone !== null) el.child(badgeZone);

  return applyKeyboardFocusMark(el, t, item.focused === true, ariaRole);
}
