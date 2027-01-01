/**
 * Pressable toggle chip primitive with independent closed tables for size,
 * tone, pressed state, optional counter badge, disabled state, and keyboard focus.
 */

import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { svg } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { type BadgeTone, badge } from './badge.ts';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

type ToggleSize = 'sm' | 'md' | 'sm-plain' | 'toolbar-wide' | 'toolbar-compact' | 'toolbar-plain';
type ToggleTone = 'cyan' | 'cyan-dim' | 'attention' | 'warning' | 'error' | 'amber' | 'neutral';

interface ToggleChipBadge {
  id?: string;
  icon?: string;
  text: string;
  tone?: BadgeTone;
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
  /** Leaves out the label, which stays in the chip's name for assistive technology. */
  iconOnly?: boolean;
  tooltip?: string;
  badge?: ToggleChipBadge | null;
  /** A second count with its own icon, in the color of the label. */
  second?: { readonly icon: string; readonly label: string } | undefined;
  /** An icon behind the label, for a chip whose press leads on to the next one. */
  trailingIcon?: string | undefined;
  /** Backwards-compatible alias for `size: 'sm'`. */
  compact?: boolean;
  focused?: boolean;
  onClick: (cx: Context) => void;
}

/**
 * Pressable boolean toggle chip for mode switches, filter chips, and option selectors.
 */
export function toggleChip(t: UiTokens, options: ToggleChipOptions): NativeElement {
  const size: ToggleSize = options.size ?? (options.compact === true ? 'sm' : 'md');
  const tone: ToggleTone = options.tone ?? 'cyan';
  const disabled = options.disabled === true;
  const icon = options.icon ?? null;
  const chipBadge = options.badge ?? null;

  const sizeSpec = TOGGLE_SIZE_TABLE[size];
  const toneSpec = TOGGLE_TONE_TABLE[tone];
  const stateColors = options.active ? toneSpec.pressed : toneSpec.idle;

  const bgColor = disabled ? t.panelBg : stateColors.bg(t);
  const borderColor = disabled ? t.hairline : stateColors.border(t);
  const textColor = disabled ? t.textDim : stateColors.text(t);

  const pill = h_flex().id(options.id);
  sizeSpec.applyBox(pill, options.width);
  pill.bg(bgColor).border(RULE.hairline).border_color(borderColor);
  sizeSpec.applyTypography(pill).text_color(textColor);

  if (!disabled) {
    pill.cursor_pointer();
  }

  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    pill.tooltip(options.tooltip);
  }

  if (!disabled) {
    pill.hover((st) => stateColors.applyHover(st, t));
    onPressClick(pill, options.id, (_e, cx) => options.onClick(cx));
  } else {
    pill.opacity(OPACITY.disabled);
  }

  if (icon !== null) {
    pill.child(svg(icon).size(sizeSpec.iconSize).flex_none().text_color(textColor));
  }
  const { second } = options;
  if (options.iconOnly === true && icon !== null) {
    pill.accessibility_label([options.label, ...(second ? [second.label] : [])].join(' · '));
  } else {
    pill.child(options.label);
    if (options.trailingIcon !== undefined) {
      pill.child(
        svg(options.trailingIcon).size(sizeSpec.iconSize).flex_none().text_color(textColor),
      );
    }
  }
  if (second !== undefined) {
    pill
      .child(svg(second.icon).size(sizeSpec.iconSize).flex_none().text_color(textColor))
      .child(second.label);
  }

  if (chipBadge !== null) {
    pill.child(
      badge(t, {
        ...(chipBadge.id !== undefined ? { id: chipBadge.id } : {}),
        variant: 'subtle',
        size: 'tag',
        tone: chipBadge.tone ?? 'gold',
        icon: chipBadge.icon,
        label: chipBadge.text,
      }),
    );
  }

  return applyKeyboardFocusMark(pill, t, options.focused === true, 'button');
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
  applyBox: (el: NativeElement, width: number | undefined) => NativeElement;
  applyTypography: (el: NativeElement) => NativeElement;
  iconSize: number;
}

const TOGGLE_SIZE_TABLE: Readonly<Record<ToggleSize, ToggleSizeSpec>> = {
  sm: {
    applyBox: (el, width) => {
      el.h(CONTROL.buttonSmH).px(SPACE.s8).gap(SPACE.s5).text_size(TEXT_SIZE.compact);
      if (width !== undefined) el.w(width).justify_center();
      return el.items_center();
    },
    applyTypography: (el) => el.font_medium(),
    iconSize: ICON_SIZE.sm,
  },
  md: {
    applyBox: (el, width) => {
      el.px(SPACE.s10).py(SPACE.s5).gap(SPACE.s5).text_size(TEXT_SIZE.body);
      if (width !== undefined) el.w(width).justify_center();
      return el.items_center();
    },
    applyTypography: (el) => el.font_medium(),
    iconSize: ICON_SIZE.sm,
  },
  'sm-plain': {
    applyBox: (el, width) => {
      if (width !== undefined) el.w(width);
      return el.h(CONTROL.buttonSmH).items_center().justify_center();
    },
    applyTypography: (el) => el.text_size(TEXT_SIZE.compact),
    iconSize: ICON_SIZE.sm,
  },
  'toolbar-wide': {
    applyBox: (el, width) => {
      if (width !== undefined) el.w(width);
      return el.h(CONTROL.buttonH).px(SPACE.s8).gap(SPACE.s6).items_center().justify_center();
    },
    applyTypography: (el) => el.text_size(TEXT_SIZE.body).font_semibold(),
    iconSize: ICON_SIZE.md,
  },
  'toolbar-compact': {
    applyBox: (el, width) => {
      if (width !== undefined) el.w(width);
      return el.h(CONTROL.buttonH).px(SPACE.s8).gap(SPACE.s5).items_center().justify_center();
    },
    applyTypography: (el) => el.text_size(TEXT_SIZE.compact),
    iconSize: ICON_SIZE.sm,
  },
  'toolbar-plain': {
    applyBox: (el, width) => {
      if (width !== undefined) el.w(width);
      return el.h(CONTROL.buttonH).items_center().justify_center();
    },
    applyTypography: (el) => el.text_size(TEXT_SIZE.compact).font_semibold(),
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
  'cyan-dim': {
    idle: {
      bg: (t) => t.panelBg,
      border: (t) => t.hairline,
      text: (t) => t.textDim,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.textMuted),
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
  error: {
    idle: {
      bg: (t) => t.panelBg,
      border: (t) => t.hairline,
      text: (t) => t.textMuted,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.error),
    },
    pressed: {
      bg: (t) => t.errorFill,
      border: (t) => t.error,
      text: (t) => t.error,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.error),
    },
  },
  warning: {
    idle: {
      bg: (t) => t.panelBg,
      border: (t) => t.hairline,
      text: (t) => t.textMuted,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.blocked),
    },
    pressed: {
      bg: (t) => t.blockedFill,
      border: (t) => t.blocked,
      text: (t) => t.blocked,
      applyHover: (st, t) => st.bg(t.blockedFill).border_color(t.blocked),
    },
  },
  amber: {
    idle: {
      bg: (t) => t.panelBg,
      border: (t) => t.hairline,
      text: (t) => t.textDim,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.decision),
    },
    pressed: {
      bg: (t) => t.decisionFill,
      border: (t) => t.decision,
      text: (t) => t.decision,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.decision),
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
