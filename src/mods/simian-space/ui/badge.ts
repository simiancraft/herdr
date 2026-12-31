/**
 * Domain-free status badge, category tag, and Tier-2 entity reference chip primitive.
 *
 * Tier-1 interactive boundary:
 * - `button`: stateless pressable actions and navigation jumps.
 * - `toggleChip`: boolean pressed toggles.
 * - `badge`: status and category tags, plus Tier-2 entity reference chips.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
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

export type BadgeVariant = 'subtle' | 'outline' | 'solid' | 'chip' | 'soft';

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

/**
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
  const spec = BADGE_SIZE_SPEC[size];

  if (variant === 'chip') {
    return renderChipBadge(t, tonePalette, options);
  }

  const resolved = resolveSurface(t, variant, tonePalette, selected, disabled);
  if (isFlatTag(variant, size, spec, options)) {
    return renderFlatTag(t, variant, tonePalette, resolved, spec, options);
  }

  let el = h_flex();
  if (spec.h !== null) {
    if (options.id !== undefined) el = el.id(options.id);
    el = el.h(spec.h).px(spec.px).gap(spec.gap).items_center();
  } else {
    el = el.flex_none().items_center().gap(spec.gap);
    if (options.id !== undefined) el = el.id(options.id);
    el = el.px(spec.px);
    if (spec.py !== null) el = el.py(spec.py);
  }

  if (resolved.bg !== null) el = el.bg(resolved.bg);
  if (resolved.border !== null) el = el.border(RULE.hairline).border_color(resolved.border);
  el = el.text_size(spec.text);
  if (resolved.semibold) el = el.font_semibold();
  el = el.text_color(resolved.text);
  if (options.tooltip !== undefined && options.tooltip.length > 0) el = el.tooltip(options.tooltip);

  if (disabled) {
    el = el.opacity(OPACITY.disabledIcon);
  } else {
    if (dimmed) el = el.opacity(OPACITY.dimmedChip);
    if (options.onClick !== undefined) {
      const handleClick = options.onClick;
      el = onPressClick(
        el
          .cursor_pointer()
          .hover((s) =>
            selected ? s.border_color(t.cyan).bg(t.cyanFill) : s.border_color(t.cyan).bg(t.hoverBg),
          ),
        options.id ?? `badge:${options.label ?? options.tooltip ?? ''}`,
        (_e, cx) => handleClick(cx),
      );
    }
  }

  el = appendBadgeContent(el, t, options, resolved.text, tone, true);
  return applyKeyboardFocusMark(el, t, focused, 'button');
}

interface TonePalette {
  text: Color;
  fill: Color;
  border: Color;
}

interface SizeSpec {
  h: number | null;
  px: number;
  py: number | null;
  gap: number;
  text: number;
}

interface VariantPalette {
  bg: Color | null;
  border: Color | null;
  text: Color;
  semibold: boolean;
}

const toneEntry = (text: Color, fill: Color, border: Color = text): TonePalette => ({
  text,
  fill,
  border,
});

const BADGE_TONE_PALETTE: Record<BadgeTone, (t: UiTokens) => TonePalette> = {
  neutral: (t) => toneEntry(t.text, t.cardBg, t.hairline),
  muted: (t) => toneEntry(t.textMuted, t.cardBg, t.hairline),
  dim: (t) => toneEntry(t.textDim, t.cardBg),
  cyan: (t) => toneEntry(t.cyan, t.cyanFill),
  link: (t) => toneEntry(t.link, t.cardBg),
  success: (t) => toneEntry(t.working, t.workingFill),
  warning: (t) => toneEntry(t.blocked, t.blockedFill),
  info: (t) => toneEntry(t.done, t.doneFill),
  idle: (t) => toneEntry(t.idle, t.cardBg),
  danger: (t) => toneEntry(t.error, t.errorFill),
  amber: (t) => toneEntry(t.decision, t.decisionFill),
  rose: (t) => toneEntry(t.cardFlag, t.cardFlagFill),
  violet: (t) => toneEntry(t.discrepancy, t.discrepancyFill),
  slate: (t) => toneEntry(t.paused, t.pausedFill),
  indigo: (t) => toneEntry(t.eventInspection, t.eventInspectionFill),
  gold: (t) => toneEntry(t.familyHighlight, t.familyFill),
  mint: (t) => toneEntry(t.kindRefactor, t.cardBg),
};

const BADGE_VARIANT_RESOLVER: Record<
  Exclude<BadgeVariant, 'chip'>,
  (t: UiTokens, p: TonePalette) => VariantPalette
> = {
  subtle: (_t, p) => ({ bg: p.fill, border: p.border, text: p.text, semibold: true }),
  outline: (_t, p) => ({ bg: null, border: p.border, text: p.text, semibold: true }),
  solid: (t, p) => ({ bg: p.text, border: p.border, text: t.onAccent, semibold: true }),
  soft: (_t, p) => ({ bg: p.fill, border: null, text: p.text, semibold: false }),
};

const BADGE_SIZE_SPEC: Record<BadgeSize, SizeSpec> = {
  micro: { h: null, px: SPACE.s4, py: null, gap: SPACE.s3, text: TEXT_SIZE.micro },
  'micro-pill': { h: null, px: SPACE.s4, py: SPACE.s1, gap: SPACE.s3, text: TEXT_SIZE.micro },
  tag: { h: null, px: SPACE.s5, py: SPACE.s1, gap: SPACE.s3, text: TEXT_SIZE.tag },
  xs: { h: null, px: SPACE.s6, py: SPACE.s1, gap: SPACE.s3, text: TEXT_SIZE.tag },
  sm: { h: null, px: SPACE.s5, py: SPACE.s2, gap: SPACE.s5, text: TEXT_SIZE.compact },
  md: { h: null, px: SPACE.s7, py: SPACE.s2, gap: SPACE.s5, text: TEXT_SIZE.compact },
  lg: { h: null, px: SPACE.s7, py: SPACE.s3, gap: SPACE.s5, text: TEXT_SIZE.body },
  bar: { h: CONTROL.buttonSmH, px: SPACE.s8, py: null, gap: SPACE.s5, text: TEXT_SIZE.compact },
};

const FLAT_SUBTLE_SIZES: ReadonlySet<BadgeSize> = new Set(['micro', 'micro-pill', 'tag']);

function isFlatTag(
  variant: Exclude<BadgeVariant, 'chip'>,
  size: BadgeSize,
  spec: SizeSpec,
  opt: BadgeOptions,
): variant is 'outline' | 'soft' | 'subtle' {
  const plain =
    spec.h === null &&
    !(opt.disabled === true || opt.dimmed === true || opt.focused === true) &&
    (opt.icon ??
      opt.glyph ??
      opt.secondaryLabel ??
      opt.trailingGlyph ??
      opt.trailingZone ??
      opt.onClick) === undefined;
  return (
    plain &&
    (variant === 'outline' ||
      variant === 'soft' ||
      (variant === 'subtle' && FLAT_SUBTLE_SIZES.has(size)))
  );
}

function renderFlatTag(
  t: UiTokens,
  variant: 'outline' | 'soft' | 'subtle',
  tonePalette: TonePalette,
  resolved: VariantPalette,
  spec: SizeSpec,
  options: BadgeOptions,
): NativeElement {
  let tag = div();
  if (options.flexNone === true) tag = tag.flex_none();

  if (variant === 'soft') {
    tag = tag.bg(resolved.bg ?? tonePalette.fill).px(spec.px);
    if (spec.py !== null) tag = tag.py(spec.py);
    tag = tag.text_size(spec.text).text_color(resolved.text);
  } else {
    const borderColor =
      options.borderTone === 'strong'
        ? t.borderStrong
        : options.borderTone === 'tone'
          ? tonePalette.text
          : (resolved.border ?? tonePalette.border);
    tag = tag.px(spec.px);
    if (spec.py !== null) tag = tag.py(spec.py);
    if (resolved.bg !== null) tag = tag.bg(resolved.bg);
    tag = tag
      .border(RULE.hairline)
      .border_color(borderColor)
      .text_size(spec.text)
      .font_semibold()
      .text_color(resolved.text);
  }

  if (options.id !== undefined) tag = tag.id(options.id);
  if (options.tooltip !== undefined && options.tooltip.length > 0)
    tag = tag.tooltip(options.tooltip);
  if (options.label !== undefined) tag = tag.child(options.label);
  return tag;
}

function renderChipBadge(
  t: UiTokens,
  tonePalette: TonePalette,
  options: BadgeOptions,
): NativeElement {
  const selected = options.selected === true;
  const dimmed = options.dimmed === true;
  const disabled = options.disabled === true;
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

  const tip = options.tooltip !== undefined && options.tooltip.length > 0 ? options.tooltip : null;
  if (disabled) {
    el = el.opacity(OPACITY.disabledIcon);
  } else {
    const handleClick = options.onClick;
    if (handleClick !== undefined) el = el.cursor_pointer();
    if (dimmed) el = el.opacity(OPACITY.dimmedChip);
    if (handleClick !== undefined) el = el.hover((s) => s.border_color(t.cyan).bg(t.hoverBg));
    if (tip !== null) el = el.tooltip(tip);
    if (handleClick !== undefined) {
      el = onPressClick(
        el,
        options.id ?? `badge-chip:${options.label ?? options.tooltip ?? ''}`,
        (_e, cx) => handleClick(cx),
      );
    }
  }

  el = appendBadgeContent(el, t, options, color, options.tone ?? 'neutral', false);
  return applyKeyboardFocusMark(el, t, options.focused === true, 'button');
}

function appendBadgeContent(
  el: NativeElement,
  t: UiTokens,
  options: BadgeOptions,
  textColor: Color,
  fallbackTone: BadgeTone,
  allowSecondary: boolean,
): NativeElement {
  let next = el;
  if (options.icon !== undefined) {
    next = next.child(svg(options.icon).size(ICON_SIZE.sm).flex_none().text_color(textColor));
  }
  if (options.glyph !== undefined) next = next.child(options.glyph);
  if (options.label !== undefined) {
    const sec = allowSecondary ? options.secondaryLabel : undefined;
    next = next.child(
      sec === undefined
        ? options.label
        : v_flex()
            .gap(SPACE.s1)
            .child(div().child(options.label))
            .child(
              div().text_size(TEXT_SIZE.micro).font_medium().text_color(t.textMuted).child(sec),
            ),
    );
  }
  if (options.trailingGlyph !== undefined) {
    const trailingTone = options.trailingTone ?? fallbackTone;
    const trailingColor =
      options.disabled === true ? t.textDim : BADGE_TONE_PALETTE[trailingTone](t).text;
    next = next.child(
      div().text_size(TEXT_SIZE.micro).text_color(trailingColor).child(options.trailingGlyph),
    );
  }
  if (options.trailingZone !== undefined) next = next.child(options.trailingZone);
  return next;
}

function resolveSurface(
  t: UiTokens,
  variant: Exclude<BadgeVariant, 'chip'>,
  p: TonePalette,
  selected: boolean,
  disabled: boolean,
): VariantPalette {
  const base = BADGE_VARIANT_RESOLVER[variant](t, p);
  if (disabled) {
    return {
      bg: variant === 'outline' ? null : t.panelBg,
      border: variant === 'soft' ? null : t.hairline,
      text: t.textDim,
      semibold: base.semibold,
    };
  }
  return selected
    ? {
        bg: t.cyanFill,
        border: t.cyan,
        text: variant === 'solid' ? p.text : base.text,
        semibold: base.semibold,
      }
    : base;
}
