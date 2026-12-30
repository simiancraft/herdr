import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { RULE, SPACE } from './tokens.ts';

export type PanelSurface = 'panel' | 'dense' | 'card' | 'scrim' | 'plate';
export type PanelDirection = 'column' | 'row';
export type PanelTone = 'neutral' | 'strong' | 'accent';
export type PanelPadding = 'none' | 'xs' | 'sm' | 'compact' | 'md' | 'lg' | 'xl' | 'bar';
export type PanelGap = 'none' | 'xs' | 'sm' | 'snug' | 'compact' | 'md' | 'lg';
export type PanelAlign = 'start' | 'center';
export type PanelJustify = 'start' | 'between';

export interface PanelOptions {
  id?: string | undefined;
  direction?: PanelDirection | undefined;
  surface?: PanelSurface | undefined;
  tone?: PanelTone | undefined;
  width?: number | undefined;
  maxWidth?: number | undefined;
  height?: number | undefined;
  fullWidth?: boolean | undefined;
  fill?: boolean | undefined;
  flexNone?: boolean | undefined;
  wrap?: boolean | undefined;
  align?: PanelAlign | undefined;
  justify?: PanelJustify | undefined;
  padding?: PanelPadding | undefined;
  paddingRight?: number | undefined;
  gap?: PanelGap | undefined;
  tooltip?: string | undefined;
  headerZone?: NativeElement | null | undefined;
  contentZone?: NativeElement | null | undefined;
  itemZones?: readonly NativeElement[] | undefined;
  footerZone?: NativeElement | null | undefined;
}

/**
 * Non-interactive structural frame for layout regions and stacked sections.
 * Use `card()` instead for bounded item/specimen cards that carry selection,
 * status accent bars, dimming, or click/focus behavior.
 */
export function panel(t: UiTokens, options: PanelOptions): NativeElement {
  const surface: PanelSurface = options.surface ?? 'panel';
  const tone: PanelTone = options.tone ?? 'neutral';
  const paddingSpec = PANEL_PADDING_SPEC[options.padding ?? 'md'];
  const gapPx = PANEL_GAP_PX[options.gap ?? 'sm'];

  let el = (options.direction ?? 'column') === 'row' ? h_flex() : v_flex();
  if (options.id !== undefined) el = el.id(options.id);
  if (options.fullWidth !== false) el = el.w_full();
  if (options.fill === true) el = el.flex_1().min_h(SPACE.s0).overflow_hidden();
  if (options.width !== undefined) el = el.w(options.width);
  if (options.maxWidth !== undefined) el = el.max_w(options.maxWidth);
  if (options.height !== undefined) el = el.h(options.height);
  if (options.flexNone === true) el = el.flex_none();
  if (options.wrap === true) el = el.flex_wrap();
  if (options.align === 'center') el = el.items_center();
  if (options.justify === 'between') el = el.justify_between();

  if (surface === 'scrim') {
    el = applyPanelPadding(el, paddingSpec, options.paddingRight);
    if (gapPx > SPACE.s0) el = el.gap(gapPx);
    el = el
      .border(RULE.hairline)
      .border_color(PANEL_TONE_BORDER[tone](t))
      .bg(PANEL_SURFACE_BG[surface](t));
  } else if (!paddingSpec.uniform) {
    if (gapPx > SPACE.s0) el = el.gap(gapPx);
    el = applyPanelPadding(el, paddingSpec, options.paddingRight);
    el = el
      .bg(PANEL_SURFACE_BG[surface](t))
      .border(RULE.hairline)
      .border_color(PANEL_TONE_BORDER[tone](t));
  } else {
    el = el
      .bg(PANEL_SURFACE_BG[surface](t))
      .border(RULE.hairline)
      .border_color(PANEL_TONE_BORDER[tone](t));
    el = applyPanelPadding(el, paddingSpec, options.paddingRight);
    if (gapPx > SPACE.s0) el = el.gap(gapPx);
  }
  if (options.tooltip !== undefined && options.tooltip.length > 0) el = el.tooltip(options.tooltip);

  if (options.headerZone != null) el = el.child(options.headerZone);
  if (options.contentZone != null) el = el.child(options.contentZone);
  if (options.itemZones !== undefined && options.itemZones.length > 0) {
    el = el.children([...options.itemZones]);
  }
  if (options.footerZone != null) el = el.child(options.footerZone);
  return el;
}

interface PanelPaddingSpec {
  readonly px: number;
  readonly py: number;
  readonly uniform: boolean;
}

function applyPanelPadding(
  el: NativeElement,
  spec: PanelPaddingSpec,
  paddingRight: number | undefined,
): NativeElement {
  let next = el;
  if (spec.uniform) {
    if (spec.px > SPACE.s0) next = next.p(spec.px);
  } else {
    if (spec.px > SPACE.s0) next = next.px(spec.px);
    if (spec.py > SPACE.s0) next = next.py(spec.py);
  }
  if (paddingRight !== undefined) next = next.pr(paddingRight);
  return next;
}

const PANEL_SURFACE_BG: Record<PanelSurface, (t: UiTokens) => Color> = {
  panel: (t) => t.panelBg,
  dense: (t) => t.panelDenseBg,
  card: (t) => t.cardBg,
  scrim: (t) => t.scrimCard,
  plate: (t) => t.scrimPlate,
};

const PANEL_TONE_BORDER: Record<PanelTone, (t: UiTokens) => Color> = {
  neutral: (t) => t.hairline,
  strong: (t) => t.borderStrong,
  accent: (t) => t.cyan,
};

const PANEL_PADDING_SPEC: Record<PanelPadding, PanelPaddingSpec> = {
  none: { px: SPACE.s0, py: SPACE.s0, uniform: true },
  xs: { px: SPACE.s6, py: SPACE.s6, uniform: true },
  sm: { px: SPACE.s8, py: SPACE.s8, uniform: true },
  compact: { px: SPACE.s10, py: SPACE.s10, uniform: true },
  md: { px: SPACE.s12, py: SPACE.s12, uniform: true },
  lg: { px: SPACE.s16, py: SPACE.s16, uniform: true },
  xl: { px: SPACE.s20, py: SPACE.s20, uniform: true },
  bar: { px: SPACE.s10, py: SPACE.s6, uniform: false },
};

const PANEL_GAP_PX: Record<PanelGap, number> = {
  none: SPACE.s0,
  xs: SPACE.s4,
  sm: SPACE.s6,
  snug: SPACE.s7,
  compact: SPACE.s8,
  md: SPACE.s10,
  lg: SPACE.s14,
};
