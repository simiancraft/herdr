/**
 * Fixed-slot square action button primitive with closed lookup tables for
 * slot kind (text or icon) and visual state.
 */

import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { svg } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';
import { withTooltip } from './tooltip.ts';

export interface ActionButtonOptions {
  id: string;
  label: string;
  icon?: string;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  focused?: boolean;
  tooltip?: string;
  onClick: (cx: Context) => void;
}

type ActionSlotKind = 'text' | 'icon';
type ActionVisualState = 'disabled' | 'active' | 'danger' | 'default';

interface ActionSlotMetrics {
  height: number;
  px: number;
  disabledOpacity: number;
}

interface ActionVisualSpec {
  bg: (t: UiTokens, slot: ActionSlotKind) => Color;
  border: (t: UiTokens, slot: ActionSlotKind) => Color;
  text: (t: UiTokens) => Color;
  applyHover: (s: NativeElement, t: UiTokens, slot: ActionSlotKind) => NativeElement;
}

const ACTION_SLOT_TABLE: Readonly<Record<ActionSlotKind, ActionSlotMetrics>> = {
  text: {
    height: CONTROL.actionButtonH,
    px: SPACE.s8,
    disabledOpacity: OPACITY.disabledText,
  },
  icon: {
    height: CONTROL.actionButtonIconH,
    px: SPACE.s6,
    disabledOpacity: OPACITY.disabledIcon,
  },
};

const ACTION_VISUAL_TABLE: Readonly<Record<ActionVisualState, ActionVisualSpec>> = {
  disabled: {
    bg: (t) => t.panelBg,
    border: (t) => t.hairline,
    text: (t) => t.textDim,
    applyHover: (s) => s,
  },
  active: {
    bg: (t) => t.cyanFill,
    border: (t) => t.cyan,
    text: (t) => t.cyan,
    applyHover: (s, t) => s.bg(t.cyanFill),
  },
  danger: {
    bg: (t, slot) => (slot === 'icon' ? t.blockedFill : t.cardBg),
    border: (t) => t.blocked,
    text: (t) => t.blocked,
    applyHover: (s, t, slot) =>
      s.bg(slot === 'icon' ? t.blockedFill : t.hoverBg).border_color(t.blocked),
  },
  default: {
    bg: (t) => t.cardBg,
    border: (t, slot) => (slot === 'icon' ? t.hairline : t.borderStrong),
    text: (t) => t.text,
    applyHover: (s, t, slot) =>
      s.bg(t.hoverBg).border_color(slot === 'icon' ? t.borderStrong : t.cyan),
  },
};

function resolveActionVisualState(options: ActionButtonOptions): ActionVisualState {
  if (options.disabled === true) return 'disabled';
  if (options.active === true) return 'active';
  if (options.danger === true) return 'danger';
  return 'default';
}

/**
 * Fixed-slot square action button that never shifts under the pointer.
 * Supports optional leading SVG icon mask while keeping exact element tree compatibility.
 */
export function actionButton(t: UiTokens, options: ActionButtonOptions): NativeElement {
  const slot: ActionSlotKind = options.icon !== undefined ? 'icon' : 'text';
  const slotMetrics = ACTION_SLOT_TABLE[slot];
  const state = resolveActionVisualState(options);
  const visual = ACTION_VISUAL_TABLE[state];
  const disabled = state === 'disabled';

  const bgColor = visual.bg(t, slot);
  const borderColor = visual.border(t, slot);
  const textColor = visual.text(t);

  const el = h_flex()
    .id(options.id)
    .flex_1()
    .h(slotMetrics.height)
    .px(slotMetrics.px)
    .gap(SPACE.s5)
    .items_center()
    .justify_center()
    .bg(bgColor)
    .border(RULE.hairline)
    .border_color(borderColor)
    .text_size(TEXT_SIZE.body)
    .font_medium()
    .text_color(textColor);

  withTooltip(el, options.tooltip);

  if (!disabled) {
    el.cursor_pointer()
      .hover((s) => visual.applyHover(s, t, slot))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        options.onClick(cx);
      });
  } else {
    el.opacity(slotMetrics.disabledOpacity);
  }

  if (options.icon !== undefined) {
    el.child(svg(options.icon).size(ICON_SIZE.md).flex_none().text_color(textColor));
  }
  el.child(options.label);

  return applyKeyboardFocusMark(el, t, options.focused === true, 'button');
}
