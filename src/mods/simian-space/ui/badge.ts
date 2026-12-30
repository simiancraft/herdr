import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type BadgeTone =
  | 'neutral'
  | 'muted'
  | 'dim'
  | 'cyan'
  | 'link'
  | 'success'
  | 'warning'
  | 'info'
  | 'idle'
  | 'danger'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'slate'
  | 'indigo'
  | 'gold'
  | 'mint';

export type BadgeVariant = 'subtle' | 'outline' | 'solid' | 'interactive' | 'chip' | 'soft';

export type BadgeSize = 'micro' | 'micro-pill' | 'tag' | 'xs' | 'sm' | 'md' | 'lg' | 'bar';

export interface BadgeOptions {
  tone?: BadgeTone | undefined;
  variant?: BadgeVariant | undefined;
  size?: BadgeSize | undefined;
  icon?: string | undefined;
  glyph?: string | undefined;
  label?: string | undefined;
  secondaryLabel?: string | undefined;
  trailingGlyph?: string | undefined;
  trailingTone?: BadgeTone | undefined;
  trailingZone?: NativeElement | undefined;
  highlighted?: boolean | undefined;
  borderTone?: 'hairline' | 'tone' | 'strong' | undefined;
  flexNone?: boolean | undefined;
  selected?: boolean | undefined;
  dimmed?: boolean | undefined;
  disabled?: boolean | undefined;
  focused?: boolean | undefined;
  id?: string | undefined;
  tooltip?: string | undefined;
  onClick?: ((cx: Context) => void) | undefined;
}

interface TonePalette {
  text: Color;
  fill: Color;
  border: Color;
}

interface SizeSpec {
  height: number | null;
  px: number;
  py: number | null;
  gap: number;
  textSize: number;
  secondaryTextSize: number;
  trailingTextSize: number;
}

interface VariantPalette {
  bg: Color | null;
  border: Color | null;
  text: Color;
  semibold: boolean;
}

/**
 * Domain-free badge and interactive chip primitive.
 * Resolves tone, variant, size, selection, disabled, dimmed, and focus as independent axes.
 */
export function badge(t: UiTokens, options: BadgeOptions): NativeElement {
  const tone = options.tone ?? 'neutral';
  const variant = options.variant ?? 'subtle';
  const size = options.size ?? 'md';
  const selected = options.selected === true;
  const dimmed = options.dimmed === true;
  const disabled = options.disabled === true;
  const focused = options.focused === true;

  const tonePalette = BADGE_TONE_PALETTE[tone](t);
  const sizeSpec = BADGE_SIZE_SPEC[size];

  if (variant === 'chip') {
    return renderChipBadge(t, tonePalette, options, selected, dimmed, disabled, focused);
  }

  const resolved = resolveSurface(t, variant, tonePalette, selected, disabled);

  const isFlatTag =
    sizeSpec.height === null &&
    !(disabled || dimmed || focused) &&
    options.icon === undefined &&
    options.glyph === undefined &&
    options.secondaryLabel === undefined &&
    options.trailingGlyph === undefined &&
    options.trailingZone === undefined &&
    options.onClick === undefined;

  if (
    isFlatTag &&
    (variant === 'outline' ||
      variant === 'soft' ||
      (variant === 'subtle' && (size === 'micro' || size === 'micro-pill' || size === 'tag')))
  ) {
    return renderFlatTag(t, variant, tonePalette, resolved, sizeSpec, options);
  }

  let el = h_flex();
  if (sizeSpec.height !== null) {
    if (options.id !== undefined) el = el.id(options.id);
    el = el.h(sizeSpec.height).px(sizeSpec.px).gap(sizeSpec.gap).items_center();
  } else {
    el = el.flex_none().items_center().gap(sizeSpec.gap);
    if (options.id !== undefined) el = el.id(options.id);
    if (variant === 'interactive') {
      el = el.h(CONTROL.chipH).px(sizeSpec.px);
    } else {
      el = el.px(sizeSpec.px);
      if (sizeSpec.py !== null) el = el.py(sizeSpec.py);
    }
  }

  if (resolved.bg !== null) el = el.bg(resolved.bg);
  if (resolved.border !== null) el = el.border(RULE.hairline).border_color(resolved.border);
  el = el.text_size(sizeSpec.textSize);
  if (resolved.semibold) el = el.font_semibold();
  el = el.text_color(resolved.text);

  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }

  if (disabled) {
    el = el.opacity(OPACITY.disabledIcon);
  } else {
    if (dimmed) el = el.opacity(OPACITY.dimmedChip);
    if (options.onClick !== undefined) {
      const handleClick = options.onClick;
      el = el
        .cursor_pointer()
        .hover((s) =>
          selected ? s.border_color(t.cyan).bg(t.cyanFill) : s.border_color(t.cyan).bg(t.hoverBg),
        )
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handleClick(cx);
        });
    }
  }

  if (options.icon !== undefined) {
    el = el.child(svg(options.icon).size(ICON_SIZE.sm).flex_none().text_color(resolved.text));
  }
  if (options.glyph !== undefined) el = el.child(options.glyph);

  if (options.label !== undefined) {
    el = el.child(buildBadgeLabel(t, options.label, options.secondaryLabel, sizeSpec));
  }

  if (options.trailingGlyph !== undefined) {
    const trailingTone = options.trailingTone ?? tone;
    const trailingColor = disabled ? t.textDim : BADGE_TONE_PALETTE[trailingTone](t).text;
    el = el.child(
      div()
        .text_size(sizeSpec.trailingTextSize)
        .text_color(trailingColor)
        .child(options.trailingGlyph),
    );
  }

  if (options.trailingZone !== undefined) {
    el = el.child(options.trailingZone);
  }

  return applyKeyboardFocusMark(el, t, focused, 'button');
}

const BADGE_TONE_PALETTE: Record<BadgeTone, (t: UiTokens) => TonePalette> = {
  neutral: (t) => ({ text: t.text, fill: t.cardBg, border: t.hairline }),
  muted: (t) => ({ text: t.textMuted, fill: t.cardBg, border: t.hairline }),
  dim: (t) => ({ text: t.textDim, fill: t.cardBg, border: t.textDim }),
  cyan: (t) => ({ text: t.cyan, fill: t.cyanFill, border: t.cyan }),
  link: (t) => ({ text: t.link, fill: t.cardBg, border: t.link }),
  success: (t) => ({ text: t.working, fill: t.workingFill, border: t.working }),
  warning: (t) => ({ text: t.blocked, fill: t.blockedFill, border: t.blocked }),
  info: (t) => ({ text: t.done, fill: t.doneFill, border: t.done }),
  idle: (t) => ({ text: t.idle, fill: t.cardBg, border: t.idle }),
  danger: (t) => ({ text: t.error, fill: t.errorFill, border: t.error }),
  amber: (t) => ({ text: t.decision, fill: t.decisionFill, border: t.decision }),
  rose: (t) => ({ text: t.cardFlag, fill: t.cardFlagFill, border: t.cardFlag }),
  violet: (t) => ({ text: t.discrepancy, fill: t.discrepancyFill, border: t.discrepancy }),
  slate: (t) => ({ text: t.paused, fill: t.pausedFill, border: t.paused }),
  indigo: (t) => ({
    text: t.eventInspection,
    fill: t.eventInspectionFill,
    border: t.eventInspection,
  }),
  gold: (t) => ({ text: t.familyHighlight, fill: t.familyFill, border: t.familyHighlight }),
  mint: (t) => ({ text: t.kindRefactor, fill: t.cardBg, border: t.kindRefactor }),
};

const BADGE_VARIANT_RESOLVER: Record<
  BadgeVariant,
  (t: UiTokens, palette: TonePalette) => VariantPalette
> = {
  subtle: (_t, p) => ({ bg: p.fill, border: p.border, text: p.text, semibold: true }),
  outline: (_t, p) => ({ bg: null, border: p.border, text: p.text, semibold: true }),
  solid: (t, p) => ({ bg: p.text, border: p.border, text: t.onAccent, semibold: true }),
  interactive: (_t, p) => ({ bg: p.fill, border: p.border, text: p.text, semibold: false }),
  chip: (t, p) => ({ bg: t.cardBg, border: p.border, text: p.text, semibold: false }),
  soft: (_t, p) => ({ bg: p.fill, border: null, text: p.text, semibold: false }),
};

const BADGE_SIZE_SPEC: Record<BadgeSize, SizeSpec> = {
  micro: {
    height: null,
    px: SPACE.s4,
    py: null,
    gap: SPACE.s3,
    textSize: TEXT_SIZE.micro,
    secondaryTextSize: TEXT_SIZE.micro,
    trailingTextSize: TEXT_SIZE.micro,
  },
  'micro-pill': {
    height: null,
    px: SPACE.s4,
    py: SPACE.s1,
    gap: SPACE.s3,
    textSize: TEXT_SIZE.micro,
    secondaryTextSize: TEXT_SIZE.micro,
    trailingTextSize: TEXT_SIZE.micro,
  },
  tag: {
    height: null,
    px: SPACE.s5,
    py: SPACE.s1,
    gap: SPACE.s3,
    textSize: TEXT_SIZE.tag,
    secondaryTextSize: TEXT_SIZE.micro,
    trailingTextSize: TEXT_SIZE.micro,
  },
  xs: {
    height: null,
    px: SPACE.s6,
    py: SPACE.s1,
    gap: SPACE.s3,
    textSize: TEXT_SIZE.tag,
    secondaryTextSize: TEXT_SIZE.micro,
    trailingTextSize: TEXT_SIZE.micro,
  },
  sm: {
    height: null,
    px: SPACE.s5,
    py: SPACE.s2,
    gap: SPACE.s5,
    textSize: TEXT_SIZE.compact,
    secondaryTextSize: TEXT_SIZE.micro,
    trailingTextSize: TEXT_SIZE.micro,
  },
  md: {
    height: null,
    px: SPACE.s7,
    py: SPACE.s2,
    gap: SPACE.s5,
    textSize: TEXT_SIZE.compact,
    secondaryTextSize: TEXT_SIZE.micro,
    trailingTextSize: TEXT_SIZE.micro,
  },
  lg: {
    height: null,
    px: SPACE.s7,
    py: SPACE.s3,
    gap: SPACE.s5,
    textSize: TEXT_SIZE.body,
    secondaryTextSize: TEXT_SIZE.micro,
    trailingTextSize: TEXT_SIZE.micro,
  },
  bar: {
    height: CONTROL.buttonSmH,
    px: SPACE.s8,
    py: null,
    gap: SPACE.s5,
    textSize: TEXT_SIZE.compact,
    secondaryTextSize: TEXT_SIZE.micro,
    trailingTextSize: TEXT_SIZE.micro,
  },
};

function renderFlatTag(
  t: UiTokens,
  variant: 'outline' | 'soft' | 'subtle',
  tonePalette: TonePalette,
  resolved: VariantPalette,
  sizeSpec: SizeSpec,
  options: BadgeOptions,
): NativeElement {
  let tag = div();
  if (options.flexNone === true) tag = tag.flex_none();

  if (variant === 'soft') {
    tag = tag.bg(resolved.bg ?? tonePalette.fill).px(sizeSpec.px);
    if (sizeSpec.py !== null) tag = tag.py(sizeSpec.py);
    tag = tag.text_size(sizeSpec.textSize).text_color(resolved.text);
  } else {
    const borderColor =
      options.borderTone === 'strong'
        ? t.borderStrong
        : options.borderTone === 'tone'
          ? tonePalette.text
          : (resolved.border ?? tonePalette.border);
    tag = tag.px(sizeSpec.px);
    if (sizeSpec.py !== null) tag = tag.py(sizeSpec.py);
    if (resolved.bg !== null) tag = tag.bg(resolved.bg);
    tag = tag
      .border(RULE.hairline)
      .border_color(borderColor)
      .text_size(sizeSpec.textSize)
      .font_semibold()
      .text_color(resolved.text);
  }

  if (options.id !== undefined) tag = tag.id(options.id);
  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    tag = tag.tooltip(options.tooltip);
  }
  if (options.label !== undefined) tag = tag.child(options.label);
  return tag;
}

function renderChipBadge(
  t: UiTokens,
  tonePalette: TonePalette,
  options: BadgeOptions,
  selected: boolean,
  dimmed: boolean,
  disabled: boolean,
  focused: boolean,
): NativeElement {
  const highlighted = options.highlighted === true;
  const bg = disabled ? t.panelBg : selected ? t.cyanFill : highlighted ? t.familyFill : t.cardBg;
  const border = disabled
    ? t.hairline
    : selected
      ? t.cyan
      : highlighted
        ? t.familyHighlight
        : options.borderTone === 'tone'
          ? tonePalette.border
          : t.hairline;
  const color = disabled ? t.textDim : tonePalette.text;

  let el = h_flex();
  if (options.id !== undefined) el = el.id(options.id);
  el = el
    .h(CONTROL.chipH)
    .px(SPACE.s5)
    .gap(SPACE.s3)
    .items_center()
    .bg(bg)
    .border(RULE.hairline)
    .border_color(border)
    .text_size(TEXT_SIZE.caption)
    .text_color(color);

  if (disabled) {
    el = el.opacity(OPACITY.disabledIcon);
  } else {
    if (options.onClick !== undefined) {
      el = el.cursor_pointer();
    }
    if (dimmed) {
      el = el.opacity(OPACITY.dimmedChip);
    }
    if (options.onClick !== undefined) {
      const handleClick = options.onClick;
      el = el.hover((s) => s.border_color(t.cyan).bg(t.hoverBg));
      if (options.tooltip !== undefined && options.tooltip.length > 0) {
        el = el.tooltip(options.tooltip);
      }
      el = el.on_click((_e, cx) => {
        cx.stop_propagation();
        handleClick(cx);
      });
    } else if (options.tooltip !== undefined && options.tooltip.length > 0) {
      el = el.tooltip(options.tooltip);
    }
  }

  if (options.icon !== undefined) {
    el = el.child(svg(options.icon).size(ICON_SIZE.sm).flex_none().text_color(color));
  }
  if (options.glyph !== undefined) el = el.child(options.glyph);
  if (options.label !== undefined) el = el.child(options.label);
  if (options.trailingGlyph !== undefined) {
    const trailingTone = options.trailingTone ?? options.tone ?? 'neutral';
    const trailingColor = disabled ? t.textDim : BADGE_TONE_PALETTE[trailingTone](t).text;
    el = el.child(
      div().text_size(TEXT_SIZE.micro).text_color(trailingColor).child(options.trailingGlyph),
    );
  }
  if (options.trailingZone !== undefined) el = el.child(options.trailingZone);

  return applyKeyboardFocusMark(el, t, focused, 'button');
}

function resolveSurface(
  t: UiTokens,
  variant: BadgeVariant,
  palette: TonePalette,
  selected: boolean,
  disabled: boolean,
): VariantPalette {
  const base = BADGE_VARIANT_RESOLVER[variant](t, palette);
  if (disabled) {
    return {
      bg: variant === 'outline' ? null : t.panelBg,
      border: variant === 'soft' ? null : t.hairline,
      text: t.textDim,
      semibold: base.semibold,
    };
  }
  if (selected) {
    return {
      bg: t.cyanFill,
      border: t.cyan,
      text: variant === 'solid' ? palette.text : base.text,
      semibold: base.semibold,
    };
  }
  return base;
}

function buildBadgeLabel(
  t: UiTokens,
  label: string,
  secondaryLabel: string | undefined,
  sizeSpec: SizeSpec,
): string | NativeElement {
  if (secondaryLabel === undefined) return label;
  return v_flex()
    .gap(SPACE.s1)
    .child(div().child(label))
    .child(
      div()
        .text_size(sizeSpec.secondaryTextSize)
        .font_medium()
        .text_color(t.textMuted)
        .child(secondaryLabel),
    );
}
