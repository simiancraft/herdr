import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { RULE, SPACE } from './tokens.ts';

export type PanelSurface = 'panel' | 'dense' | 'card' | 'scrim' | 'plate';
export type PanelDirection = 'column' | 'row';
export type PanelTone = 'neutral' | 'strong' | 'accent';
export type PanelPadding = 'none' | 'xs' | 'sm' | 'compact' | 'md' | 'lg' | 'xl';
export type PanelGap = 'none' | 'xs' | 'sm' | 'snug' | 'compact' | 'md' | 'lg';

export interface PanelOptions {
  id?: string | undefined;
  direction?: PanelDirection | undefined;
  surface?: PanelSurface | undefined;
  tone?: PanelTone | undefined;
  maxWidth?: number | undefined;
  height?: number | undefined;
  fill?: boolean | undefined;
  flexNone?: boolean | undefined;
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
  const paddingPx = PANEL_PADDING_PX[options.padding ?? 'md'];
  const gapPx = PANEL_GAP_PX[options.gap ?? 'sm'];

  let el = (options.direction ?? 'column') === 'row' ? h_flex() : v_flex();
  if (options.id !== undefined) el = el.id(options.id);
  el = el.w_full();
  if (options.fill === true) el = el.flex_1().min_h(SPACE.s0).overflow_hidden();
  if (options.maxWidth !== undefined) el = el.max_w(options.maxWidth);
  if (options.height !== undefined) el = el.h(options.height);
  if (options.flexNone === true) el = el.flex_none();

  el = el
    .bg(PANEL_SURFACE_BG[surface](t))
    .border(RULE.hairline)
    .border_color(PANEL_TONE_BORDER[tone](t));
  if (paddingPx > SPACE.s0) el = el.p(paddingPx);
  if (options.paddingRight !== undefined) el = el.pr(options.paddingRight);
  if (gapPx > SPACE.s0) el = el.gap(gapPx);
  if (options.tooltip !== undefined && options.tooltip.length > 0) el = el.tooltip(options.tooltip);

  if (options.headerZone != null) el = el.child(options.headerZone);
  if (options.contentZone != null) el = el.child(options.contentZone);
  if (options.itemZones !== undefined && options.itemZones.length > 0) {
    el = el.children([...options.itemZones]);
  }
  if (options.footerZone != null) el = el.child(options.footerZone);
  return el;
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

const PANEL_PADDING_PX: Record<PanelPadding, number> = {
  none: SPACE.s0,
  xs: SPACE.s6,
  sm: SPACE.s8,
  compact: SPACE.s10,
  md: SPACE.s12,
  lg: SPACE.s16,
  xl: SPACE.s20,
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
