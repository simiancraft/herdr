import { h_flex, v_flex } from 'gpui-base';
import type { ClickEvent, Color, Context, NativeElement, Role } from 'gpui-kit';
import { div } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { OPACITY, RULE, SPACE } from './tokens.ts';

export type CardSurface =
  | 'panel'
  | 'dense'
  | 'card'
  | 'scrim'
  | 'tinted'
  | 'tray'
  | 'subtle'
  | 'transparent'
  | 'outline'
  | 'ghost'
  | 'soft';

export type CardLayout = 'stack' | 'row' | 'inline';

export type CardTone =
  | 'neutral'
  | 'strong'
  | 'muted'
  | 'transparent'
  | 'cyan'
  | 'success'
  | 'warning'
  | 'danger'
  | 'amber'
  | 'gold'
  | 'violet'
  | 'slate';

export type CardPadding =
  | 'xs'
  | 'sm'
  | 'compact'
  | 'inset'
  | 'md'
  | 'tile'
  | 'pill'
  | 'callout'
  | 'tall'
  | 'chip'
  | 'badge';

export type CardGap = 'xxs' | 'tiny' | 'xs' | 'tight' | 'sm' | 'snug' | 'compact' | 'md';
export type CardAlign = 'stretch' | 'center';
export type CardJustify = 'start' | 'center';

export interface CardFade {
  readonly active: boolean;
  readonly opacity: number;
}

export interface CardOptions {
  id?: string | undefined;
  layout?: CardLayout | undefined;
  surface?: CardSurface | undefined;
  tone?: CardTone | undefined;
  accentBar?: boolean | undefined;
  width?: number | undefined;
  height?: number | undefined;
  fixedHeight?: number | undefined;
  overflowHidden?: boolean | undefined;
  minWidth?: number | undefined;
  fullWidth?: boolean | undefined;
  flexNone?: boolean | undefined;
  grow?: boolean | undefined;
  align?: CardAlign | undefined;
  justify?: CardJustify | undefined;
  padding?: CardPadding | undefined;
  gap?: CardGap | undefined;
  selected?: boolean | undefined;
  dimmed?: boolean | undefined;
  opacity?: number | undefined;
  fade?: CardFade | undefined;
  disabled?: boolean | undefined;
  focused?: boolean | undefined;
  role?: Role | undefined;
  tooltip?: string | undefined;
  headerZone?: NativeElement | null | undefined;
  contentZone?: NativeElement | null | undefined;
  footerZone?: NativeElement | null | undefined;
  actionZone?: NativeElement | null | undefined;
  itemZones?: readonly NativeElement[] | undefined;
  onClick?: ((cx: Context, event: ClickEvent) => void) | undefined;
}

/**
 * Bounded item or specimen card with independent surface, layout, tone, accent bar,
 * spacing, selection, dimming, disabled, and optional click/focus behavior.
 * Use `panel()` instead for non-interactive structural layout frames.
 */
export function card(t: UiTokens, options: CardOptions): NativeElement {
  const layout: CardLayout = options.layout ?? 'stack';
  const surfaceSpec = CARD_SURFACE_META[options.surface ?? 'panel'];
  const tone: CardTone = options.tone ?? 'neutral';
  const tonePalette = CARD_TONE_META[tone](t);
  const selected = options.selected === true;
  const disabled = options.disabled === true;
  const onClick = !disabled ? (options.onClick ?? null) : null;
  const ctx: CardCtx = {
    t,
    options,
    layout,
    pad: CARD_PADDING_SPEC[options.padding ?? 'md'],
    gapPx: CARD_GAP_PX[options.gap ?? 'sm'],
    tone: tonePalette,
    bg: surfaceSpec.bg(t, tonePalette, selected),
    border: disabled
      ? t.hairline
      : (surfaceSpec.border?.(t, tonePalette, selected) ??
        (selected && tone === 'neutral' ? t.cyan : tonePalette.border)),
    borderWidth: surfaceSpec.borderWidth?.(selected) ?? RULE.hairline,
    accentBar: options.accentBar === true,
    selected,
    opacity:
      options.opacity ??
      CARD_OPACITY_STATE[disabled ? 'disabled' : options.dimmed === true ? 'dimmed' : 'normal'],
    onClick,
  };

  let el = buildShell(surfaceSpec, ctx);
  if (options.tooltip !== undefined && options.tooltip.length > 0) el = el.tooltip(options.tooltip);
  if (disabled) el = el.disabled(true);
  el = mountCardZones(surfaceSpec.applyInteract(el, ctx), options, onClick !== null);

  const ariaRole: Role = options.role ?? (options.onClick !== undefined ? 'button' : 'region');
  return applyKeyboardFocusMark(el, t, options.focused === true, ariaRole);
}

interface CardTonePalette {
  readonly border: Color;
  readonly hoverBorder: Color;
  readonly fill: Color;
}

interface CardPaddingSpec {
  readonly px: number;
  readonly apply: (el: NativeElement) => NativeElement;
  readonly applyStack?: (el: NativeElement, gap: number) => NativeElement;
}

interface CardCtx {
  readonly t: UiTokens;
  readonly options: CardOptions;
  readonly layout: CardLayout;
  readonly pad: CardPaddingSpec;
  readonly gapPx: number;
  readonly tone: CardTonePalette;
  readonly bg: Color | null;
  readonly border: Color;
  readonly borderWidth: number;
  readonly accentBar: boolean;
  readonly selected: boolean;
  readonly opacity: number | null;
  readonly onClick: ((cx: Context, event: ClickEvent) => void) | null;
}

type CardApplier = (el: NativeElement, ctx: CardCtx) => NativeElement;

interface CardSurfaceSpec {
  readonly bg: (t: UiTokens, p: CardTonePalette, sel: boolean) => Color | null;
  readonly border?: (t: UiTokens, p: CardTonePalette, sel: boolean) => Color;
  readonly borderWidth?: (sel: boolean) => number;
  readonly applyStack?: CardApplier;
  readonly applyInline?: CardApplier;
  readonly applyInteract: CardApplier;
}

type CardOpacityKey = 'normal' | 'dimmed' | 'disabled';

const CARD_TONE_META: Record<CardTone, (t: UiTokens) => CardTonePalette> = {
  neutral: (t) => ({ border: t.hairline, hoverBorder: t.cyan, fill: t.cardBg }),
  strong: (t) => ({ border: t.borderStrong, hoverBorder: t.borderStrong, fill: t.cardBg }),
  muted: (t) => ({ border: t.hairline, hoverBorder: t.cyan, fill: t.cardBg }),
  transparent: (t) => ({ border: t.transparent, hoverBorder: t.cyan, fill: t.transparent }),
  cyan: (t) => ({ border: t.cyan, hoverBorder: t.cyan, fill: t.cyanFill }),
  success: (t) => ({ border: t.working, hoverBorder: t.working, fill: t.workingFill }),
  warning: (t) => ({ border: t.blocked, hoverBorder: t.blocked, fill: t.blockedFill }),
  danger: (t) => ({ border: t.error, hoverBorder: t.error, fill: t.errorFill }),
  amber: (t) => ({ border: t.decision, hoverBorder: t.decision, fill: t.decisionFill }),
  gold: (t) => ({ border: t.familyHighlight, hoverBorder: t.familyHighlight, fill: t.familyFill }),
  violet: (t) => ({ border: t.discrepancy, hoverBorder: t.discrepancy, fill: t.discrepancyFill }),
  slate: (t) => ({ border: t.paused, hoverBorder: t.paused, fill: t.pausedFill }),
};

const CARD_PADDING_SPEC: Record<CardPadding, CardPaddingSpec> = {
  xs: { px: SPACE.s6, apply: (el) => el.p(SPACE.s6) },
  sm: { px: SPACE.s8, apply: (el) => el.p(SPACE.s8) },
  compact: { px: SPACE.s10, apply: (el) => el.p(SPACE.s10) },
  inset: { px: SPACE.s11, apply: (el) => el.p(SPACE.s11) },
  md: { px: SPACE.s12, apply: (el) => el.p(SPACE.s12) },
  tile: {
    px: SPACE.s10,
    apply: (el) => el.px(SPACE.s10).py(SPACE.s8),
    applyStack: (el, gap) => el.gap(gap).px(SPACE.s10).py(SPACE.s8),
  },
  pill: { px: SPACE.s10, apply: (el) => el.px(SPACE.s10).py(SPACE.s6) },
  callout: { px: SPACE.s8, apply: (el) => el.px(SPACE.s8).py(SPACE.s8) },
  tall: { px: SPACE.s16, apply: (el) => el.py(SPACE.s28).px(SPACE.s16) },
  chip: { px: SPACE.s8, apply: (el) => el.px(SPACE.s8).py(SPACE.s3) },
  badge: { px: SPACE.s6, apply: (el) => el.px(SPACE.s6).py(SPACE.s4) },
};

const CARD_GAP_PX: Record<CardGap, number> = {
  xxs: SPACE.s2,
  tiny: SPACE.s3,
  xs: SPACE.s4,
  tight: SPACE.s5,
  sm: SPACE.s6,
  snug: SPACE.s7,
  compact: SPACE.s8,
  md: SPACE.s10,
};

const CARD_SURFACE_META: Record<CardSurface, CardSurfaceSpec> = {
  panel: stdSurface((t) => t.panelBg),
  dense: stdSurface((t) => t.panelDenseBg),
  card: stdSurface((t) => t.cardBg),
  tinted: stdSurface((_t, p) => p.fill),
  scrim: {
    bg: (t, _p, sel) => (sel ? t.cyanFill : t.scrimCard),
    applyStack: (el, c) =>
      applyBg(applyBorder(c.pad.apply(applyAlign(el, c.options)).gap(c.gapPx), c), c.bg),
    applyInteract: interactAfter((s, c) => hoverBB(s, c, c.tone.hoverBorder, c.t.scrimCardHover)),
  },
  tray: {
    bg: (t) => t.panelBg,
    border: selBorder,
    borderWidth: (sel) => (sel ? RULE.strong : RULE.hairline),
    applyStack: (el, c) => c.pad.apply(applyPaint(applyAlign(el, c.options), c)).gap(c.gapPx),
    applyInteract: interactFirst((s, c) => s.bg(c.t.panelDenseBg)),
  },
  subtle: {
    bg: (t) => t.panelBg,
    applyInteract: interactFirst((s, c) => hoverBB(s, c, c.tone.hoverBorder, c.t.panelDenseBg)),
  },
  transparent: {
    bg: (t, _p, sel) => (sel ? t.cyanFill : null),
    applyInteract: interactFirst((s, c) => s.bg(c.selected ? c.t.cyanFill : c.t.hoverBg)),
  },
  outline: {
    bg: (t, _p, sel) => (sel ? t.cyanFill : t.panelBg),
    applyStack: (el, c) => {
      const base = c.pad.apply(el);
      return applyPaint(
        (c.options.align === 'center' ? base.items_center() : base).gap(c.gapPx),
        c,
      );
    },
    applyInline: (el, c) =>
      applyPaint(c.pad.apply(el).items_center().gap(c.gapPx), c, RULE.hairline),
    applyInteract: interactFirst((s, c) => (c.accentBar ? s : s.border_color(c.tone.hoverBorder))),
  },
  ghost: {
    bg: (t, _p, sel) => (sel ? t.scrimSelected : t.transparent),
    border: selBorder,
    applyInteract: interactFirst((s, c) => hoverBB(s, c, c.t.borderStrong, c.t.scrimHover)),
  },
  soft: {
    bg: (t, _p, sel) => (sel ? t.scrimPlanetSelected : t.scrimSoft),
    border: selBorder,
    applyStack: (el, c) => {
      const body = c.pad.apply(applyPaint(el, c)).gap(c.gapPx);
      return c.options.align === 'center' ? body.items_center() : body;
    },
    applyInteract: interactAfter((s, c) => hoverBB(s, c, c.t.cyan, c.t.panelDenseBg)),
  },
};

const CARD_OPACITY_STATE: Record<CardOpacityKey, number | null> = {
  normal: null,
  dimmed: OPACITY.emphasisLow,
  disabled: OPACITY.disabledIcon,
};

function selBorder(t: UiTokens, p: CardTonePalette, sel: boolean): Color {
  return sel ? t.cyan : p.border;
}

function stdSurface(bg: (t: UiTokens, p: CardTonePalette) => Color): CardSurfaceSpec {
  return {
    bg: (t, p, sel) => (sel ? t.cyanFill : bg(t, p)),
    applyInteract: interactFirst((s, c) => {
      const next = s.bg(c.selected ? c.t.cyanFill : c.t.hoverBg);
      return c.accentBar ? next : next.border_color(c.tone.hoverBorder);
    }),
  };
}

function hoverBB(s: NativeElement, c: CardCtx, border: Color, bg: Color): NativeElement {
  return (c.accentBar ? s : s.border_color(border)).bg(bg);
}

function applyBg(el: NativeElement, bg: Color | null): NativeElement {
  return bg !== null ? el.bg(bg) : el;
}

function applyBorder(el: NativeElement, c: CardCtx, width = c.borderWidth): NativeElement {
  return c.accentBar
    ? el.border_l(RULE.accent).border_color(c.border)
    : el.border(width).border_color(c.border);
}

function applyPaint(el: NativeElement, c: CardCtx, width = c.borderWidth): NativeElement {
  return applyBorder(applyBg(el, c.bg), c, width);
}

function applyAlign(el: NativeElement, opts: CardOptions): NativeElement {
  const next = opts.align === 'center' ? el.items_center() : el;
  return opts.justify === 'center' ? next.justify_center() : next;
}

function applyOpacity(el: NativeElement, c: CardCtx): NativeElement {
  const fade = c.options.fade;
  if (fade !== undefined) return el.when(fade.active, (node) => node.opacity(fade.opacity));
  return c.opacity !== null ? el.opacity(c.opacity) : el;
}

function bindHoverClick(el: NativeElement, c: CardCtx, applyHover: CardApplier): NativeElement {
  const onClick = c.onClick;
  if (onClick === null) return el;
  return onPressClick(
    el.hover((s) => applyHover(s, c)),
    c.options.id ?? `card:${c.options.surface ?? 'default'}:${c.layout}`,
    (e, cx) => onClick(cx, e),
  );
}

function interactFirst(applyHover: CardApplier): CardApplier {
  return (el, c) => {
    const base = applyOpacity(el, c);
    const ready = c.onClick !== null && c.layout !== 'row' ? base.cursor_pointer() : base;
    return bindHoverClick(ready, c, applyHover);
  };
}

function interactAfter(applyHover: CardApplier): CardApplier {
  return (el, c) => {
    const base = c.onClick !== null && c.layout !== 'row' ? el.cursor_pointer() : el;
    return bindHoverClick(applyOpacity(base, c), c, applyHover);
  };
}

function buildShell(spec: CardSurfaceSpec, c: CardCtx): NativeElement {
  const opts = c.options;
  if (c.layout === 'inline') {
    const inlineEl = opts.id !== undefined ? h_flex().id(opts.id) : h_flex();
    return spec.applyInline
      ? spec.applyInline(inlineEl, c)
      : applyPaint(c.pad.apply(inlineEl).gap(c.gapPx).items_center(), c, RULE.hairline);
  }
  let el = c.layout === 'row' ? h_flex() : v_flex();
  if (opts.id !== undefined) el = el.id(opts.id);
  if (opts.fullWidth !== false) el = el.w_full();
  if (opts.fixedHeight !== undefined) el = el.h(opts.fixedHeight).flex_none();
  if (opts.overflowHidden === true) el = el.overflow_hidden();
  if (opts.minWidth !== undefined) el = el.min_w(opts.minWidth);
  if (c.layout === 'row') {
    if (opts.align === 'center') el = el.items_center();
    if (opts.height !== undefined) el = el.h(opts.height).flex_none();
    el = el.px(c.pad.px).items_center().justify_between().gap(c.gapPx);
    if (c.onClick !== null) el = el.cursor_pointer();
    return applyPaint(el, c, RULE.hairline);
  }
  if (opts.width !== undefined) el = el.w(opts.width);
  if (opts.flexNone === true) el = el.flex_none();
  if (opts.grow === true) el = el.flex_grow(1);
  if (spec.applyStack !== undefined) return spec.applyStack(el, c);
  const base = applyAlign(el, opts);
  const spaced = c.pad.applyStack
    ? c.pad.applyStack(base, c.gapPx)
    : c.pad.apply(base).gap(c.gapPx);
  return applyPaint(spaced, c);
}

function mountCardZones(el: NativeElement, opts: CardOptions, interactive: boolean): NativeElement {
  const header = opts.headerZone ?? null;
  const content = opts.contentZone ?? null;
  const footer = opts.footerZone ?? null;
  const rawAction = opts.actionZone ?? null;
  const action = rawAction !== null ? wrapActionZone(rawAction, interactive) : null;

  let next = el;
  if (header !== null) next = next.child(action !== null ? pairWithAction(header, action) : header);
  if (content !== null) next = next.child(content);
  if (opts.itemZones !== undefined) {
    for (const zone of opts.itemZones) next = next.child(zone);
  }
  if (footer !== null) {
    next = next.child(header === null && action !== null ? pairWithAction(footer, action) : footer);
  } else if (header === null && action !== null) {
    next = next.child(action);
  }
  return next;
}

function pairWithAction(zone: NativeElement, action: NativeElement): NativeElement {
  const row = h_flex().w_full().items_center().justify_between().gap(SPACE.s8);
  return row.child(div().min_w(SPACE.s0).flex_1().child(zone)).child(action);
}

function wrapActionZone(actionZone: NativeElement, guardBubble: boolean): NativeElement {
  const wrapper = h_flex().flex_none().items_center().gap(SPACE.s6);
  if (!guardBubble) return wrapper.child(actionZone);
  const stop = (_event: unknown, cx: Context): void => cx.stop_propagation();
  return wrapper.on_mouse_down('left', stop).on_click(stop).child(actionZone);
}
