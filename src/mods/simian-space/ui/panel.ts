import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { OPACITY, RULE, SPACE } from './tokens.ts';

export type PanelSurface = 'panel' | 'dense' | 'card' | 'scrim' | 'plate';

export type PanelDirection = 'column' | 'row';

export type PanelTone =
  | 'neutral'
  | 'strong'
  | 'cyan'
  | 'working'
  | 'blocked'
  | 'done'
  | 'error'
  | 'decision'
  | 'family'
  | 'discrepancy'
  | 'flag'
  | 'paused';

export type PanelPadding = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type PanelGap = 'none' | 'xs' | 'sm' | 'compact' | 'md' | 'lg';

export interface PanelOptions {
  id?: string | undefined;
  direction?: PanelDirection | undefined;
  surface?: PanelSurface | undefined;
  tone?: PanelTone | undefined;
  accentBar?: boolean | undefined;
  maxWidth?: number | undefined;
  height?: number | undefined;
  flexNone?: boolean | undefined;
  padding?: PanelPadding | undefined;
  paddingRight?: number | undefined;
  gap?: PanelGap | undefined;
  dimmed?: boolean | undefined;
  tooltip?: string | undefined;
  headerZone?: NativeElement | null | undefined;
  contentZone?: NativeElement | null | undefined;
  itemZones?: readonly NativeElement[] | undefined;
  footerZone?: NativeElement | null | undefined;
  actionZone?: NativeElement | null | undefined;
}

/**
 * Static bordered surface container with independent surface, direction, tone,
 * accent bar, spacing, and dimming axes.
 */
export function panel(t: UiTokens, options: PanelOptions): NativeElement {
  const direction: PanelDirection = options.direction ?? 'column';
  const surface: PanelSurface = options.surface ?? 'panel';
  const tone: PanelTone = options.tone ?? 'neutral';
  const padding: PanelPadding = options.padding ?? 'md';
  const gap: PanelGap = options.gap ?? 'sm';
  const accentBar = options.accentBar === true;
  const dimmed = options.dimmed === true;

  let el = direction === 'row' ? h_flex() : v_flex();
  if (options.id !== undefined) {
    el = el.id(options.id);
  }
  el = el.w_full();
  if (options.maxWidth !== undefined) {
    el = el.max_w(options.maxWidth);
  }
  if (options.height !== undefined) {
    el = el.h(options.height);
  }
  if (options.flexNone === true) {
    el = el.flex_none();
  }
  el = el.bg(PANEL_SURFACE_BG[surface](t));
  el = PANEL_BORDER_STYLE[accentBar ? 'accent-left' : 'all'](el, PANEL_TONE_BORDER[tone](t));

  const paddingPx = PANEL_PADDING_PX[padding];
  if (paddingPx > SPACE.s0) {
    el = el.p(paddingPx);
  }
  if (options.paddingRight !== undefined) {
    el = el.pr(options.paddingRight);
  }

  const gapPx = PANEL_GAP_PX[gap];
  if (gapPx > SPACE.s0) {
    el = el.gap(gapPx);
  }

  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }

  if (dimmed) {
    el = el.opacity(OPACITY.emphasisLow);
  }

  const headerZone = options.headerZone ?? null;
  const contentZone = options.contentZone ?? null;
  const footerZone = options.footerZone ?? null;
  const actionZone = options.actionZone ?? null;
  const actionSlot =
    actionZone !== null
      ? h_flex().flex_none().items_center().gap(SPACE.s6).child(actionZone)
      : null;

  if (headerZone !== null && actionSlot !== null) {
    el = el.child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(SPACE.s8)
        .child(div().min_w(SPACE.s0).flex_1().child(headerZone))
        .child(actionSlot),
    );
  } else if (headerZone !== null) {
    el = el.child(headerZone);
  }

  if (contentZone !== null) {
    el = el.child(contentZone);
  }

  if (options.itemZones !== undefined && options.itemZones.length > 0) {
    el = el.children([...options.itemZones]);
  }

  if (footerZone !== null && headerZone === null && actionSlot !== null) {
    el = el.child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(SPACE.s8)
        .child(div().min_w(SPACE.s0).flex_1().child(footerZone))
        .child(actionSlot),
    );
  } else if (footerZone !== null) {
    el = el.child(footerZone);
  } else if (headerZone === null && actionSlot !== null) {
    el = el.child(actionSlot);
  }

  return el;
}

type PanelBorderKind = 'all' | 'accent-left';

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
  cyan: (t) => t.cyan,
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  error: (t) => t.error,
  decision: (t) => t.decision,
  family: (t) => t.familyHighlight,
  discrepancy: (t) => t.discrepancy,
  flag: (t) => t.cardFlag,
  paused: (t) => t.paused,
};

const PANEL_PADDING_PX: Record<PanelPadding, number> = {
  none: SPACE.s0,
  xs: SPACE.s6,
  sm: SPACE.s8,
  md: SPACE.s12,
  lg: SPACE.s16,
  xl: SPACE.s20,
};

const PANEL_GAP_PX: Record<PanelGap, number> = {
  none: SPACE.s0,
  xs: SPACE.s4,
  sm: SPACE.s6,
  compact: SPACE.s8,
  md: SPACE.s10,
  lg: SPACE.s14,
};

const PANEL_BORDER_STYLE: Record<
  PanelBorderKind,
  (el: NativeElement, color: Color) => NativeElement
> = {
  all: (el, color) => el.border(RULE.hairline).border_color(color),
  'accent-left': (el, color) => el.border_l(RULE.accent).border_color(color),
};
