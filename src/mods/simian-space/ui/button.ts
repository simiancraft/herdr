/**
 * Pressable button primitive supporting standard toolbar/inline buttons, fixed-slot square
 * action buttons, compact text buttons, borderless inline drill buttons, chip buttons, and
 * borderless text-link buttons via independent closed lookup tables.
 */

import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type ButtonVariant = 'standard' | 'action' | 'compact' | 'inline' | 'chip' | 'link';
export type ButtonTone =
  | 'default'
  | 'accent'
  | 'attention'
  | 'danger'
  | 'gold'
  | 'quiet'
  | 'ghost'
  | 'ghost-clear'
  | 'surface'
  | 'dense'
  | 'muted'
  | 'panel-dim'
  | 'subtle'
  | 'violet'
  | 'bare';
export type ButtonSize =
  | 'mini'
  | 'tag'
  | 'xs'
  | 'pill'
  | 'pip'
  | 'compact'
  | 'sm'
  | 'md'
  | 'toolbar'
  | 'toolbar-plain'
  | 'banner'
  | 'icon';
export type ButtonLayout = 'auto' | 'fill' | 'block' | 'intrinsic' | 'none';
export type ButtonAlign = 'center' | 'start';
export type ButtonIconTone = 'inherit' | 'success';

export interface ButtonOptions {
  id: string;
  variant?: ButtonVariant;
  label?: string;
  labelColor?: Color;
  icon?: string;
  iconTone?: ButtonIconTone;
  leadingZone?: NativeElement | null;
  trailingZone?: NativeElement | null;
  tone?: ButtonTone;
  size?: ButtonSize;
  layout?: ButtonLayout;
  align?: ButtonAlign;
  width?: number;
  selected?: boolean;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  focused?: boolean;
  stopMouseDown?: boolean;
  tooltip?: string;
  onClick?: (cx: Context) => void;
}

interface ButtonToneStyle {
  bg: ((t: UiTokens) => Color) | null;
  disabledBg?: ((t: UiTokens) => Color) | null;
  border: ((t: UiTokens) => Color) | null;
  text: (t: UiTokens) => Color;
  selectedBg: (t: UiTokens) => Color;
  selectedBorder: (t: UiTokens) => Color;
  selectedText: (t: UiTokens) => Color;
  hoverBg: (t: UiTokens) => Color;
  hoverBorder: ((t: UiTokens) => Color) | null;
  hoverText: (t: UiTokens) => Color | null;
  medium: boolean;
  useWhenBorder?: boolean;
  omitSelectedHoverBorder?: boolean;
  omitIconOnlyTextStyle?: boolean;
  cursorBeforeTooltip?: boolean;
}

interface ButtonSizeMetrics {
  width: number | null;
  height: number | null;
  px: number;
  py: number | null;
  gap: number;
  textSize: number;
  iconSize: number;
  inlineBox?: boolean;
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

interface CompactToneStyle {
  bg: ((t: UiTokens) => Color) | null;
  selectedBg?: (t: UiTokens) => Color;
  border: (t: UiTokens) => Color;
  text: (t: UiTokens) => Color;
  selectedBorder: (t: UiTokens) => Color;
  selectedText: (t: UiTokens) => Color;
  applyHover: (s: NativeElement, t: UiTokens) => NativeElement;
  medium: boolean;
}

interface CompactSizeMetrics {
  px: number;
  py: number;
  textSize: number;
}

interface ChipToneStyle {
  bg: ((t: UiTokens) => Color) | null;
  border: (t: UiTokens) => Color;
  text: (t: UiTokens) => Color;
  selectedBg: (t: UiTokens) => Color;
  selectedBorder: (t: UiTokens) => Color;
  selectedText: (t: UiTokens) => Color;
  hoverBg: (t: UiTokens) => Color;
  hoverBorder: (t: UiTokens) => Color;
}

interface ChipSizeMetrics {
  container: 'div' | 'h_flex';
  px: number;
  py: number | null;
  height?: number | null;
  flexCenter?: boolean;
  gap: number;
  textSize: number;
  pointer: boolean;
}

interface LinkToneStyle {
  text: (t: UiTokens) => Color;
  selectedText: (t: UiTokens) => Color;
  hoverText: (t: UiTokens) => Color;
}

/**
 * Domain-free button primitive supporting standard buttons, fixed-slot action buttons,
 * compact text buttons, borderless inline buttons, and compact link/jump chip buttons
 * via independent tone, size, layout, state, tooltip, and keyboard focus mark axes.
 */
export function button(t: UiTokens, options: ButtonOptions): NativeElement {
  const variant = options.variant ?? 'standard';
  return BUTTON_VARIANT_RENDERER[variant](t, options);
}

const BUTTON_VARIANT_RENDERER: Readonly<
  Record<ButtonVariant, (t: UiTokens, options: ButtonOptions) => NativeElement>
> = {
  standard: renderStandardButton,
  action: renderActionButton,
  compact: renderCompactButton,
  inline: renderInlineButton,
  chip: renderChipButton,
  link: renderLinkButton,
};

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
  gold: {
    bg: (t) => t.familyFill,
    border: (t) => t.familyHighlight,
    text: (t) => t.familyHighlight,
    selectedBg: (t) => t.familyFill,
    selectedBorder: (t) => t.familyHighlight,
    selectedText: (t) => t.familyHighlight,
    hoverBg: (t) => t.familyFill,
    hoverBorder: (t) => t.familyHighlight,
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
  'ghost-clear': {
    bg: null,
    border: (t) => t.transparent,
    text: (t) => t.textMuted,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: null,
    hoverText: (t) => t.text,
    medium: false,
    useWhenBorder: true,
    omitSelectedHoverBorder: true,
    cursorBeforeTooltip: true,
  },
  surface: {
    bg: (t) => t.panelBg,
    border: (t) => t.borderStrong,
    text: (t) => t.text,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: (t) => t.cyan,
    hoverText: (t) => t.cyan,
    medium: false,
  },
  dense: {
    bg: (t) => t.panelDenseBg,
    border: (t) => t.borderStrong,
    text: (t) => t.text,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: (t) => t.text,
    hoverText: () => null,
    medium: true,
  },
  muted: {
    bg: (t) => t.cardBg,
    disabledBg: (t) => t.cardBg,
    border: (t) => t.borderStrong,
    text: (t) => t.textMuted,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: (t) => t.cyan,
    hoverText: (t) => t.text,
    medium: false,
  },
  'panel-dim': {
    bg: (t) => t.panelBg,
    border: (t) => t.hairline,
    text: (t) => t.textDim,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.cyanFill,
    hoverBorder: (t) => t.cyan,
    hoverText: (t) => t.cyan,
    medium: true,
  },
  subtle: {
    bg: (t) => t.cardBg,
    border: null,
    text: (t) => t.textMuted,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: null,
    hoverText: (t) => t.text,
    medium: false,
  },
  violet: {
    bg: (t) => t.discrepancyFill,
    border: (t) => t.discrepancy,
    text: (t) => t.discrepancy,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: (t) => t.discrepancy,
    hoverText: (t) => t.text,
    medium: true,
  },
  bare: {
    bg: null,
    border: null,
    text: (t) => t.textMuted,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: null,
    hoverText: () => null,
    medium: false,
    omitIconOnlyTextStyle: true,
    cursorBeforeTooltip: true,
  },
};

const BUTTON_SIZE_TABLE: Readonly<Record<ButtonSize, ButtonSizeMetrics>> = {
  mini: {
    width: null,
    height: null,
    px: SPACE.s5,
    py: SPACE.s1,
    gap: SPACE.s4,
    textSize: TEXT_SIZE.mini,
    iconSize: ICON_SIZE.xs,
  },
  tag: {
    width: null,
    height: null,
    px: SPACE.s5,
    py: SPACE.s1,
    gap: SPACE.s4,
    textSize: TEXT_SIZE.tag,
    iconSize: ICON_SIZE.xs,
  },
  xs: {
    width: null,
    height: null,
    px: SPACE.s5,
    py: SPACE.s1,
    gap: SPACE.s4,
    textSize: TEXT_SIZE.tag,
    iconSize: ICON_SIZE.xs,
  },
  pill: {
    width: null,
    height: null,
    px: SPACE.s8,
    py: SPACE.s2,
    gap: SPACE.s0,
    textSize: TEXT_SIZE.compact,
    iconSize: ICON_SIZE.sm,
    inlineBox: true,
  },
  pip: {
    width: null,
    height: CONTROL.buttonSmH,
    px: SPACE.s8,
    py: null,
    gap: SPACE.s6,
    textSize: TEXT_SIZE.compact,
    iconSize: ICON_SIZE.sm,
  },
  compact: {
    width: null,
    height: CONTROL.buttonSmH,
    px: SPACE.s9,
    py: null,
    gap: SPACE.s0,
    textSize: TEXT_SIZE.body,
    iconSize: ICON_SIZE.sm,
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
  'toolbar-plain': {
    width: null,
    height: CONTROL.buttonH,
    px: SPACE.s0,
    py: null,
    gap: SPACE.s0,
    textSize: TEXT_SIZE.body,
    iconSize: ICON_SIZE.md,
  },
  banner: {
    width: null,
    height: null,
    px: SPACE.s8,
    py: SPACE.s6,
    gap: SPACE.s6,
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
  block: (el) => el.w_full(),
  intrinsic: (el) => el,
  none: (el) => el,
};

const BUTTON_ICON_TONE_COLOR: Readonly<
  Record<ButtonIconTone, (t: UiTokens, fallback: Color) => Color>
> = {
  inherit: (_t, fallback) => fallback,
  success: (t) => t.working,
};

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

const COMPACT_DEFAULT_TONE: CompactToneStyle = {
  bg: (t) => t.panelDenseBg,
  border: (t) => t.hairline,
  text: (t) => t.textMuted,
  selectedBorder: (t) => t.cyan,
  selectedText: (t) => t.cyan,
  applyHover: (s, t) => s.bg(t.hoverBg).text_color(t.text),
  medium: false,
};

const COMPACT_TONE_TABLE: Readonly<Partial<Record<ButtonTone, CompactToneStyle>>> = {
  default: COMPACT_DEFAULT_TONE,
  accent: {
    bg: (t) => t.cyanFill,
    border: (t) => t.cyan,
    text: (t) => t.cyan,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    applyHover: (s, t) => s.bg(t.cyanFill),
    medium: true,
  },
  attention: {
    bg: (t) => t.blockedFill,
    border: (t) => t.blocked,
    text: (t) => t.blocked,
    selectedBorder: (t) => t.blocked,
    selectedText: (t) => t.blocked,
    applyHover: (s, t) => s.bg(t.blockedFill),
    medium: true,
  },
  danger: {
    bg: (t) => t.panelDenseBg,
    border: (t) => t.error,
    text: (t) => t.text,
    selectedBorder: (t) => t.error,
    selectedText: (t) => t.text,
    applyHover: (s, t) => s.bg(t.hoverBg),
    medium: true,
  },
  gold: {
    bg: (t) => t.panelDenseBg,
    border: (t) => t.familyHighlight,
    text: (t) => t.text,
    selectedBorder: (t) => t.familyHighlight,
    selectedText: (t) => t.text,
    applyHover: (s, t) => s.bg(t.hoverBg),
    medium: false,
  },
  quiet: {
    bg: (t) => t.panelBg,
    border: (t) => t.hairline,
    text: (t) => t.textMuted,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    applyHover: (s, t) => s.border_color(t.borderStrong).bg(t.hoverBg).text_color(t.text),
    medium: false,
  },
  ghost: {
    bg: null,
    border: (t) => t.hairline,
    text: (t) => t.textMuted,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    applyHover: (s, t) => s.border_color(t.borderStrong).text_color(t.text),
    medium: false,
  },
  muted: {
    bg: (t) => t.cardBg,
    border: (t) => t.hairline,
    text: (t) => t.textDim,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    applyHover: (s, t) => s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
    medium: false,
  },
  'panel-dim': {
    bg: (t) => t.panelBg,
    selectedBg: (t) => t.cyanFill,
    border: (t) => t.hairline,
    text: (t) => t.textDim,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    applyHover: (s, t) => s.border_color(t.cyan).text_color(t.cyan).bg(t.cyanFill),
    medium: true,
  },
};

const COMPACT_DEFAULT_SIZE: CompactSizeMetrics = {
  px: SPACE.s8,
  py: SPACE.s3,
  textSize: TEXT_SIZE.caption,
};

const COMPACT_SIZE_TABLE: Readonly<Partial<Record<ButtonSize, CompactSizeMetrics>>> = {
  mini: { px: SPACE.s5, py: SPACE.s1, textSize: TEXT_SIZE.mini },
  tag: { px: SPACE.s5, py: SPACE.s1, textSize: TEXT_SIZE.tag },
  xs: { px: SPACE.s8, py: SPACE.s2, textSize: TEXT_SIZE.caption },
  sm: COMPACT_DEFAULT_SIZE,
  md: { px: SPACE.s8, py: SPACE.s3, textSize: TEXT_SIZE.compact },
  toolbar: { px: SPACE.s8, py: SPACE.s3, textSize: TEXT_SIZE.body },
  icon: { px: SPACE.s6, py: SPACE.s2, textSize: TEXT_SIZE.caption },
};

const CHIP_DEFAULT_TONE: ChipToneStyle = {
  bg: (t) => t.cardBg,
  border: (t) => t.hairline,
  text: (t) => t.link,
  selectedBg: (t) => t.cyanFill,
  selectedBorder: (t) => t.cyan,
  selectedText: (t) => t.cyan,
  hoverBg: (t) => t.hoverBg,
  hoverBorder: (t) => t.cyan,
};

const CHIP_TONE_TABLE: Readonly<Partial<Record<ButtonTone, ChipToneStyle>>> = {
  default: CHIP_DEFAULT_TONE,
  accent: {
    bg: (t) => t.cyanFill,
    border: (t) => t.cyan,
    text: (t) => t.cyan,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.cyanFill,
    hoverBorder: (t) => t.cyan,
  },
  attention: {
    bg: (t) => t.cardBg,
    border: (t) => t.blocked,
    text: (t) => t.link,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: (t) => t.cyan,
  },
  danger: {
    bg: (t) => t.cardBg,
    border: (t) => t.error,
    text: (t) => t.error,
    selectedBg: (t) => t.errorFill,
    selectedBorder: (t) => t.error,
    selectedText: (t) => t.error,
    hoverBg: (t) => t.errorFill,
    hoverBorder: (t) => t.error,
  },
  quiet: {
    bg: (t) => t.panelBg,
    border: (t) => t.borderStrong,
    text: (t) => t.cyanMuted,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.cyanFill,
    hoverBorder: (t) => t.cyan,
  },
  ghost: {
    bg: null,
    border: (t) => t.borderStrong,
    text: (t) => t.cyanMuted,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.cyanFill,
    hoverBorder: (t) => t.cyan,
  },
  dense: {
    bg: (t) => t.panelDenseBg,
    border: (t) => t.hairline,
    text: (t) => t.link,
    selectedBg: (t) => t.cyanFill,
    selectedBorder: (t) => t.cyan,
    selectedText: (t) => t.cyan,
    hoverBg: (t) => t.hoverBg,
    hoverBorder: (t) => t.cyan,
  },
};

const CHIP_DEFAULT_SIZE: ChipSizeMetrics = {
  container: 'div',
  px: SPACE.s7,
  py: SPACE.s2,
  gap: SPACE.s0,
  textSize: TEXT_SIZE.caption,
  pointer: true,
};

const CHIP_SIZE_TABLE: Readonly<Partial<Record<ButtonSize, ChipSizeMetrics>>> = {
  xs: {
    container: 'div',
    px: SPACE.s6,
    py: SPACE.s2,
    gap: SPACE.s0,
    textSize: TEXT_SIZE.caption,
    pointer: false,
  },
  pill: {
    container: 'div',
    px: SPACE.s5,
    py: null,
    height: CONTROL.chipH,
    flexCenter: true,
    gap: SPACE.s0,
    textSize: TEXT_SIZE.caption,
    pointer: true,
  },
  sm: CHIP_DEFAULT_SIZE,
  md: {
    container: 'h_flex',
    px: SPACE.s10,
    py: SPACE.s5,
    gap: SPACE.s6,
    textSize: TEXT_SIZE.body,
    pointer: true,
  },
  toolbar: {
    container: 'h_flex',
    px: SPACE.s10,
    py: SPACE.s5,
    gap: SPACE.s6,
    textSize: TEXT_SIZE.body,
    pointer: true,
  },
  icon: {
    container: 'div',
    px: SPACE.s6,
    py: SPACE.s2,
    gap: SPACE.s0,
    textSize: TEXT_SIZE.caption,
    pointer: true,
  },
};

const LINK_DEFAULT_TONE: LinkToneStyle = {
  text: (t) => t.link,
  selectedText: (t) => t.cyan,
  hoverText: (t) => t.text,
};

const LINK_TONE_TABLE: Readonly<Partial<Record<ButtonTone, LinkToneStyle>>> = {
  default: LINK_DEFAULT_TONE,
  violet: {
    text: (t) => t.discrepancy,
    selectedText: (t) => t.cyan,
    hoverText: (t) => t.text,
  },
  muted: {
    text: (t) => t.textMuted,
    selectedText: (t) => t.cyan,
    hoverText: (t) => t.text,
  },
};

const LINK_SIZE_TABLE: Readonly<Partial<Record<ButtonSize, number>>> = {
  xs: TEXT_SIZE.caption,
  sm: TEXT_SIZE.compact,
  md: TEXT_SIZE.body,
};

function resolveActionVisualState(options: ButtonOptions): ActionVisualState {
  if (options.disabled === true) return 'disabled';
  if (options.active === true || options.selected === true) return 'active';
  if (options.danger === true) return 'danger';
  return 'default';
}

function renderActionButton(t: UiTokens, options: ButtonOptions): NativeElement {
  const slot: ActionSlotKind = options.icon !== undefined ? 'icon' : 'text';
  const slotMetrics = ACTION_SLOT_TABLE[slot];
  const state = resolveActionVisualState(options);
  const visual = ACTION_VISUAL_TABLE[state];
  const disabled = state === 'disabled';

  const bgColor = visual.bg(t, slot);
  const borderColor = visual.border(t, slot);
  const textColor = disabled ? visual.text(t) : (options.labelColor ?? visual.text(t));

  const el = h_flex().id(options.id);
  if (options.layout === 'block') {
    el.w_full();
  } else {
    el.flex_1();
  }
  el.h(slotMetrics.height)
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

  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    el.tooltip(options.tooltip);
  }

  if (!disabled && options.onClick !== undefined) {
    const onClick = options.onClick;
    el.cursor_pointer()
      .hover((s) => visual.applyHover(s, t, slot))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
      });
  } else if (disabled) {
    el.opacity(slotMetrics.disabledOpacity);
  }

  if (options.icon !== undefined) {
    el.child(svg(options.icon).size(ICON_SIZE.md).flex_none().text_color(textColor));
  }
  if (options.leadingZone !== undefined && options.leadingZone !== null) {
    el.child(options.leadingZone);
  }
  if (options.label !== undefined && options.label.length > 0) {
    el.child(options.label);
  }

  return applyKeyboardFocusMark(el, t, options.focused === true, 'button');
}

function resolveStandardColors(
  t: UiTokens,
  toneSpec: ButtonToneStyle,
  options: ButtonOptions,
  selected: boolean,
  disabled: boolean,
): { bgColor: Color | null; borderColor: Color | null; textColor: Color } {
  const bgColor: Color | null = disabled
    ? toneSpec.disabledBg !== undefined
      ? toneSpec.disabledBg !== null
        ? toneSpec.disabledBg(t)
        : null
      : toneSpec.bg === null
        ? null
        : t.panelBg
    : selected
      ? toneSpec.selectedBg(t)
      : toneSpec.bg !== null
        ? toneSpec.bg(t)
        : null;
  const borderColor: Color | null = disabled
    ? toneSpec.border !== null
      ? t.hairline
      : null
    : selected
      ? toneSpec.selectedBorder(t)
      : toneSpec.border !== null
        ? toneSpec.border(t)
        : null;
  const textColor = disabled
    ? t.textDim
    : selected
      ? toneSpec.selectedText(t)
      : (options.labelColor ?? toneSpec.text(t));
  return { bgColor, borderColor, textColor };
}

function applyStandardSurface(
  el: NativeElement,
  t: UiTokens,
  toneSpec: ButtonToneStyle,
  bgColor: Color | null,
  borderColor: Color | null,
  selected: boolean,
  disabled: boolean,
): void {
  if (toneSpec.useWhenBorder === true && !disabled) {
    el.when(selected, (node) =>
      node
        .bg(toneSpec.selectedBg(t))
        .border(RULE.hairline)
        .border_color(toneSpec.selectedBorder(t)),
    ).when(!selected, (node) =>
      node
        .border(RULE.hairline)
        .border_color(toneSpec.border !== null ? toneSpec.border(t) : t.transparent),
    );
    return;
  }
  if (bgColor !== null) el.bg(bgColor);
  if (borderColor !== null) el.border(RULE.hairline).border_color(borderColor);
}

function renderStandardButton(t: UiTokens, options: ButtonOptions): NativeElement {
  const tone = options.tone ?? 'default';
  const size = options.size ?? 'md';
  const layout = options.layout ?? 'auto';
  const selected = options.selected === true || options.active === true;
  const disabled = options.disabled === true;
  const toneSpec = BUTTON_TONE_TABLE[tone];
  const sizeSpec = BUTTON_SIZE_TABLE[size];
  const interactive = !disabled && options.onClick !== undefined;
  const { bgColor, borderColor, textColor } = resolveStandardColors(
    t,
    toneSpec,
    options,
    selected,
    disabled,
  );
  const hasLabel = options.label !== undefined && options.label.length > 0;
  const omitRootText = toneSpec.omitIconOnlyTextStyle === true && !hasLabel;
  const useInlineDiv =
    sizeSpec.inlineBox === true &&
    options.icon === undefined &&
    options.leadingZone === undefined &&
    options.trailingZone === undefined;

  const el = (useInlineDiv ? div() : h_flex()).id(options.id);
  BUTTON_LAYOUT_TABLE[layout](el);
  if (options.width !== undefined) {
    el.w(options.width);
  } else if (sizeSpec.width !== null) {
    el.w(sizeSpec.width);
  }
  if (sizeSpec.height !== null) el.h(sizeSpec.height);
  if (sizeSpec.px > SPACE.s0) el.px(sizeSpec.px);
  if (sizeSpec.py !== null) el.py(sizeSpec.py);
  if (sizeSpec.gap > SPACE.s0) el.gap(sizeSpec.gap);
  if (!useInlineDiv) {
    el.items_center();
    if (options.align !== 'start') el.justify_center();
  }
  applyStandardSurface(el, t, toneSpec, bgColor, borderColor, selected, disabled);
  if (!omitRootText) {
    el.text_size(sizeSpec.textSize);
    if (toneSpec.medium) el.font_medium();
    el.text_color(textColor);
  }

  const hasTooltip = options.tooltip !== undefined && options.tooltip.trim().length > 0;
  if (interactive && toneSpec.cursorBeforeTooltip === true) {
    el.cursor_pointer();
  }
  if (hasTooltip && options.tooltip !== undefined) {
    el.tooltip(options.tooltip);
  }

  if (interactive) {
    const onClick = options.onClick;
    const hoverBg = selected ? toneSpec.selectedBg(t) : toneSpec.hoverBg(t);
    const hoverBorder = selected
      ? toneSpec.omitSelectedHoverBorder === true
        ? null
        : toneSpec.selectedBorder(t)
      : (toneSpec.hoverBorder?.(t) ?? null);
    const hoverText = selected ? null : toneSpec.hoverText(t);
    if (toneSpec.cursorBeforeTooltip !== true) {
      el.cursor_pointer();
    }
    el.hover((s) => {
      s.bg(hoverBg);
      if (hoverBorder !== null) s.border_color(hoverBorder);
      if (hoverText !== null) s.text_color(hoverText);
      return s;
    });
    if (options.stopMouseDown === true) {
      el.on_mouse_down('left', (_e, cx) => cx.stop_propagation());
    }
    el.on_click((_e, cx) => {
      cx.stop_propagation();
      onClick?.(cx);
    });
  } else if (disabled) {
    el.opacity(OPACITY.disabled);
  }

  if (options.icon !== undefined) {
    const iconColor = disabled
      ? textColor
      : BUTTON_ICON_TONE_COLOR[options.iconTone ?? 'inherit'](t, textColor);
    el.child(svg(options.icon).size(sizeSpec.iconSize).flex_none().text_color(iconColor));
  }
  if (options.leadingZone !== undefined && options.leadingZone !== null) {
    el.child(options.leadingZone);
  }
  if (hasLabel && options.label !== undefined) {
    el.child(options.label);
  }
  if (options.trailingZone !== undefined && options.trailingZone !== null) {
    el.child(options.trailingZone);
  }

  return applyKeyboardFocusMark(el, t, options.focused === true, 'button');
}

function renderCompactButton(t: UiTokens, options: ButtonOptions): NativeElement {
  const tone = options.tone ?? 'default';
  const size = options.size ?? 'sm';
  const layout = options.layout ?? 'auto';
  const selected = options.selected === true || options.active === true;
  const disabled = options.disabled === true;
  const toneSpec = COMPACT_TONE_TABLE[tone] ?? COMPACT_DEFAULT_TONE;
  const sizeSpec = COMPACT_SIZE_TABLE[size] ?? COMPACT_DEFAULT_SIZE;
  const interactive = !disabled && options.onClick !== undefined;

  const bgColor: Color | null =
    toneSpec.bg === null
      ? null
      : disabled
        ? t.panelBg
        : selected && toneSpec.selectedBg !== undefined
          ? toneSpec.selectedBg(t)
          : toneSpec.bg(t);
  const borderColor = disabled
    ? t.hairline
    : selected
      ? toneSpec.selectedBorder(t)
      : toneSpec.border(t);
  const textColor = disabled
    ? t.textDim
    : selected
      ? toneSpec.selectedText(t)
      : (options.labelColor ?? toneSpec.text(t));

  const el = div().id(options.id);
  BUTTON_LAYOUT_TABLE[layout](el);
  el.px(sizeSpec.px).py(sizeSpec.py);
  if (bgColor !== null) el.bg(bgColor);
  el.border(RULE.hairline).border_color(borderColor).text_size(sizeSpec.textSize);
  if (toneSpec.medium) el.font_medium();
  el.text_color(textColor);

  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    el.tooltip(options.tooltip);
  }

  if (interactive) {
    const onClick = options.onClick;
    el.cursor_pointer().hover((s) => toneSpec.applyHover(s, t));
    if (options.stopMouseDown === true) {
      el.on_mouse_down('left', (_e, cx) => cx.stop_propagation());
    }
    el.on_click((_e, cx) => {
      cx.stop_propagation();
      onClick?.(cx);
    });
  }

  if (options.label !== undefined && options.label.length > 0) {
    el.child(options.label);
  }

  return applyKeyboardFocusMark(el, t, options.focused === true, 'button');
}

function renderInlineButton(t: UiTokens, options: ButtonOptions): NativeElement {
  const disabled = options.disabled === true;
  const interactive = !disabled && options.onClick !== undefined;
  const textColor = disabled ? t.textDim : (options.labelColor ?? t.text);

  const el = h_flex()
    .id(options.id)
    .items_center()
    .justify_center()
    .py(SPACE.s5)
    .px(SPACE.s9)
    .gap(SPACE.s6);

  if (interactive) {
    el.cursor_pointer();
  }
  el.text_color(textColor);

  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    el.tooltip(options.tooltip);
  }

  if (interactive && options.onClick !== undefined) {
    const onClick = options.onClick;
    el.hover((s) => s.bg(t.cyanFill).text_color(t.cyan)).on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    });
  } else if (disabled) {
    el.opacity(OPACITY.disabled);
  }

  if (options.icon !== undefined) {
    el.child(svg(options.icon).size(ICON_SIZE.lg));
  }
  if (options.label !== undefined && options.label.length > 0) {
    el.child(div().text_size(TEXT_SIZE.lead).child(options.label));
  }

  return applyKeyboardFocusMark(el, t, options.focused === true, 'button');
}

function renderChipButton(t: UiTokens, options: ButtonOptions): NativeElement {
  const tone = options.tone ?? 'default';
  const size = options.size ?? 'sm';
  const selected = options.selected === true || options.active === true;
  const disabled = options.disabled === true;
  const toneSpec = CHIP_TONE_TABLE[tone] ?? CHIP_DEFAULT_TONE;
  const sizeSpec = CHIP_SIZE_TABLE[size] ?? CHIP_DEFAULT_SIZE;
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
  const textColor = disabled
    ? t.textDim
    : selected
      ? toneSpec.selectedText(t)
      : (options.labelColor ?? toneSpec.text(t));

  const el = (sizeSpec.container === 'h_flex' ? h_flex() : div()).id(options.id).px(sizeSpec.px);
  if (sizeSpec.py !== null) el.py(sizeSpec.py);
  if (sizeSpec.height !== undefined && sizeSpec.height !== null) el.h(sizeSpec.height);
  if (sizeSpec.flexCenter === true) el.flex().items_center();
  if (sizeSpec.gap > SPACE.s0) el.gap(sizeSpec.gap);
  if (bgColor !== null) el.bg(bgColor);
  el.border(RULE.hairline)
    .border_color(borderColor)
    .text_size(sizeSpec.textSize)
    .text_color(textColor);

  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    el.tooltip(options.tooltip);
  }

  if (interactive && options.onClick !== undefined) {
    const onClick = options.onClick;
    if (sizeSpec.pointer) el.cursor_pointer();
    el.hover((s) => s.border_color(toneSpec.hoverBorder(t)).bg(toneSpec.hoverBg(t)));
    if (options.stopMouseDown === true) {
      el.on_mouse_down('left', (_e, cx) => cx.stop_propagation());
    }
    el.on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    });
  } else if (disabled) {
    el.opacity(OPACITY.disabled);
  }

  if (options.leadingZone !== undefined && options.leadingZone !== null) {
    el.child(options.leadingZone);
  }
  if (options.label !== undefined && options.label.length > 0) {
    el.child(options.label);
  }
  if (options.trailingZone !== undefined && options.trailingZone !== null) {
    el.child(options.trailingZone);
  }

  return applyKeyboardFocusMark(el, t, options.focused === true, 'button');
}

function renderLinkButton(t: UiTokens, options: ButtonOptions): NativeElement {
  const tone = options.tone ?? 'default';
  const size = options.size ?? 'md';
  const selected = options.selected === true || options.active === true;
  const disabled = options.disabled === true;
  const toneSpec = LINK_TONE_TABLE[tone] ?? LINK_DEFAULT_TONE;
  const textSize = LINK_SIZE_TABLE[size] ?? TEXT_SIZE.body;
  const interactive = !disabled && options.onClick !== undefined;
  const textColor = disabled
    ? t.textDim
    : selected
      ? toneSpec.selectedText(t)
      : (options.labelColor ?? toneSpec.text(t));

  const el = div().id(options.id).text_size(textSize).font_medium().text_color(textColor);

  if (options.tooltip !== undefined && options.tooltip.trim().length > 0) {
    el.tooltip(options.tooltip);
  }

  if (interactive && options.onClick !== undefined) {
    const onClick = options.onClick;
    el.cursor_pointer().hover((s) => s.text_color(toneSpec.hoverText(t)));
    if (options.stopMouseDown === true) {
      el.on_mouse_down('left', (_e, cx) => cx.stop_propagation());
    }
    el.on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    });
  } else if (disabled) {
    el.opacity(OPACITY.disabled);
  }

  if (options.label !== undefined && options.label.length > 0) {
    el.child(options.label);
  }

  return applyKeyboardFocusMark(el, t, options.focused === true, 'button');
}
