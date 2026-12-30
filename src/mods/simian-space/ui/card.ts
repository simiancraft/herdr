import { h_flex, v_flex } from 'gpui-base';
import type { ClickEvent, Color, Context, NativeElement, Role } from 'gpui-kit';
import { div } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { OPACITY, RULE, SPACE } from './tokens.ts';

export type CardSurface =
  | 'panel'
  | 'dense'
  | 'card'
  | 'scrim'
  | 'plate'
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
  | 'info'
  | 'danger'
  | 'amber'
  | 'gold'
  | 'violet'
  | 'rose'
  | 'slate';

export type CardPadding =
  | 'none'
  | 'xs'
  | 'sm'
  | 'compact'
  | 'tight'
  | 'inset'
  | 'md'
  | 'lg'
  | 'tile'
  | 'pill'
  | 'callout'
  | 'tall'
  | 'chip'
  | 'badge';
export type CardGap =
  'none' | 'xxs' | 'tiny' | 'xs' | 'tight' | 'sm' | 'snug' | 'compact' | 'md' | 'lg';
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
  const surface: CardSurface = options.surface ?? 'panel';
  const tone: CardTone = options.tone ?? 'neutral';
  const padding: CardPadding = options.padding ?? 'md';
  const gap: CardGap = options.gap ?? 'sm';
  const fullWidth = options.fullWidth !== false;
  const accentBar = options.accentBar === true;
  const selected = options.selected === true;
  const dimmed = options.dimmed === true;
  const disabled = options.disabled === true;
  const focused = options.focused === true;
  const interactive = options.onClick !== undefined && !disabled;

  const surfaceStyle = CARD_SURFACE_META[surface];
  const toneStyle = CARD_TONE_META[tone];
  const bgColor = selected ? surfaceStyle.selectedBg(t) : surfaceStyle.bg(t, toneStyle);
  const borderColor = resolveBorderColor(t, surfaceStyle, toneStyle, tone, selected, disabled);
  const borderWidth = selected ? surfaceStyle.selectedBorderWidth : RULE.hairline;
  const opacity =
    options.opacity !== undefined
      ? options.opacity
      : CARD_OPACITY_STATE[resolveOpacityKey(disabled, dimmed)];
  const opacityAfterCursor = surfaceStyle.opacityAfterCursor === true;

  const paddingSpec = CARD_PADDING_SPEC[padding];
  const gapPx = CARD_GAP_PX[gap];

  let el =
    layout === 'row'
      ? buildRowShell(
          options,
          fullWidth,
          paddingSpec.px,
          gapPx,
          bgColor,
          accentBar,
          borderColor,
          interactive,
        )
      : layout === 'inline'
        ? buildInlineShell(
            options,
            surfaceStyle,
            paddingSpec,
            gapPx,
            bgColor,
            accentBar,
            borderColor,
          )
        : buildStackShell(
            options,
            surfaceStyle,
            fullWidth,
            paddingSpec,
            gapPx,
            bgColor,
            accentBar,
            borderWidth,
            borderColor,
          );

  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }

  if (disabled) {
    el = el.disabled(true);
  }

  if (!opacityAfterCursor) {
    el = applyCardOpacity(el, opacity, options.fade);
  }

  if (interactive && options.onClick !== undefined) {
    const onClick = options.onClick;
    if (layout !== 'row') {
      el = el.cursor_pointer();
    }
    if (opacityAfterCursor) {
      el = applyCardOpacity(el, opacity, options.fade);
    }
    el = applyCardHover(el, t, surfaceStyle, toneStyle, tone, selected, accentBar).on_click(
      (event, cx) => {
        cx.stop_propagation();
        onClick(cx, event);
      },
    );
  } else if (opacityAfterCursor) {
    el = applyCardOpacity(el, opacity, options.fade);
  }

  el = mountCardZones(el, options, interactive);

  const ariaRole: Role = options.role ?? (options.onClick !== undefined ? 'button' : 'region');
  return applyKeyboardFocusMark(el, t, focused, ariaRole);
}

type CardShellOrder =
  'default' | 'tray' | 'pad-align-gap' | 'pad-gap-border-bg' | 'bg-border-pad-gap-align';

interface CardSurfaceStyle {
  bg: (t: UiTokens, tone: CardToneStyle) => Color | null;
  selectedBg: (t: UiTokens) => Color | null;
  hoverBg: (t: UiTokens) => Color | null;
  selectedHoverBg: (t: UiTokens) => Color | null;
  hoverBorder: boolean;
  hoverBorderColor?: (t: UiTokens) => Color;
  hoverBorderFirst?: boolean;
  selectedBorderWidth: number;
  selectedOverridesTone: boolean;
  shellOrder?: CardShellOrder;
  opacityAfterCursor?: boolean;
}

interface CardPaddingSpec {
  readonly px: number;
  readonly py: number;
  readonly uniform: boolean;
  readonly order?: 'xy' | 'yx';
  readonly afterGap?: boolean;
}

interface CardToneStyle {
  border: (t: UiTokens) => Color;
  hoverBorder: (t: UiTokens) => Color;
  fill: (t: UiTokens) => Color;
}

type CardBorderKind = 'all' | 'accent-left';
type CardOpacityKey = 'normal' | 'dimmed' | 'disabled';

const CARD_SURFACE_META: Record<CardSurface, CardSurfaceStyle> = {
  panel: {
    bg: (t) => t.panelBg,
    selectedBg: (t) => t.cyanFill,
    hoverBg: (t) => t.hoverBg,
    selectedHoverBg: (t) => t.cyanFill,
    hoverBorder: true,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: false,
  },
  dense: {
    bg: (t) => t.panelDenseBg,
    selectedBg: (t) => t.cyanFill,
    hoverBg: (t) => t.hoverBg,
    selectedHoverBg: (t) => t.cyanFill,
    hoverBorder: true,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: false,
  },
  card: {
    bg: (t) => t.cardBg,
    selectedBg: (t) => t.cyanFill,
    hoverBg: (t) => t.hoverBg,
    selectedHoverBg: (t) => t.cyanFill,
    hoverBorder: true,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: false,
  },
  scrim: {
    bg: (t) => t.scrimCard,
    selectedBg: (t) => t.cyanFill,
    hoverBg: (t) => t.scrimCardHover,
    selectedHoverBg: (t) => t.scrimCardHover,
    hoverBorder: true,
    hoverBorderFirst: true,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: false,
    shellOrder: 'pad-gap-border-bg',
    opacityAfterCursor: true,
  },
  plate: {
    bg: (t) => t.scrimPlate,
    selectedBg: (t) => t.cyanFill,
    hoverBg: (t) => t.hoverBg,
    selectedHoverBg: (t) => t.cyanFill,
    hoverBorder: true,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: false,
  },
  tinted: {
    bg: (t, tone) => tone.fill(t),
    selectedBg: (t) => t.cyanFill,
    hoverBg: (t) => t.hoverBg,
    selectedHoverBg: (t) => t.cyanFill,
    hoverBorder: true,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: false,
  },
  tray: {
    bg: (t) => t.panelBg,
    selectedBg: (t) => t.panelBg,
    hoverBg: (t) => t.panelDenseBg,
    selectedHoverBg: (t) => t.panelDenseBg,
    hoverBorder: false,
    selectedBorderWidth: RULE.strong,
    selectedOverridesTone: true,
    shellOrder: 'tray',
  },
  subtle: {
    bg: (t) => t.panelBg,
    selectedBg: (t) => t.panelBg,
    hoverBg: (t) => t.panelDenseBg,
    selectedHoverBg: (t) => t.panelDenseBg,
    hoverBorder: true,
    hoverBorderFirst: true,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: false,
  },
  transparent: {
    bg: () => null,
    selectedBg: (t) => t.cyanFill,
    hoverBg: (t) => t.hoverBg,
    selectedHoverBg: (t) => t.cyanFill,
    hoverBorder: false,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: false,
  },
  outline: {
    bg: (t) => t.panelBg,
    selectedBg: (t) => t.cyanFill,
    hoverBg: () => null,
    selectedHoverBg: () => null,
    hoverBorder: true,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: false,
    shellOrder: 'pad-align-gap',
  },
  ghost: {
    bg: (t) => t.transparent,
    selectedBg: (t) => t.scrimSelected,
    hoverBg: (t) => t.scrimHover,
    selectedHoverBg: (t) => t.scrimHover,
    hoverBorder: true,
    hoverBorderColor: (t) => t.borderStrong,
    hoverBorderFirst: true,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: true,
  },
  soft: {
    bg: (t) => t.scrimSoft,
    selectedBg: (t) => t.scrimPlanetSelected,
    hoverBg: (t) => t.panelDenseBg,
    selectedHoverBg: (t) => t.panelDenseBg,
    hoverBorder: true,
    hoverBorderColor: (t) => t.cyan,
    hoverBorderFirst: true,
    selectedBorderWidth: RULE.hairline,
    selectedOverridesTone: true,
    shellOrder: 'bg-border-pad-gap-align',
    opacityAfterCursor: true,
  },
};

const CARD_TONE_META: Record<CardTone, CardToneStyle> = {
  neutral: { border: (t) => t.hairline, hoverBorder: (t) => t.cyan, fill: (t) => t.cardBg },
  strong: {
    border: (t) => t.borderStrong,
    hoverBorder: (t) => t.borderStrong,
    fill: (t) => t.cardBg,
  },
  muted: { border: (t) => t.hairline, hoverBorder: (t) => t.cyan, fill: (t) => t.cardBg },
  transparent: {
    border: (t) => t.transparent,
    hoverBorder: (t) => t.cyan,
    fill: (t) => t.transparent,
  },
  cyan: { border: (t) => t.cyan, hoverBorder: (t) => t.cyan, fill: (t) => t.cyanFill },
  success: { border: (t) => t.working, hoverBorder: (t) => t.working, fill: (t) => t.workingFill },
  warning: { border: (t) => t.blocked, hoverBorder: (t) => t.blocked, fill: (t) => t.blockedFill },
  info: { border: (t) => t.done, hoverBorder: (t) => t.done, fill: (t) => t.doneFill },
  danger: { border: (t) => t.error, hoverBorder: (t) => t.error, fill: (t) => t.errorFill },
  amber: {
    border: (t) => t.decision,
    hoverBorder: (t) => t.decision,
    fill: (t) => t.decisionFill,
  },
  gold: {
    border: (t) => t.familyHighlight,
    hoverBorder: (t) => t.familyHighlight,
    fill: (t) => t.familyFill,
  },
  violet: {
    border: (t) => t.discrepancy,
    hoverBorder: (t) => t.discrepancy,
    fill: (t) => t.discrepancyFill,
  },
  rose: { border: (t) => t.cardFlag, hoverBorder: (t) => t.cardFlag, fill: (t) => t.cardFlagFill },
  slate: { border: (t) => t.paused, hoverBorder: (t) => t.paused, fill: (t) => t.pausedFill },
};

const CARD_PADDING_SPEC: Record<CardPadding, CardPaddingSpec> = {
  none: { px: SPACE.s0, py: SPACE.s0, uniform: true },
  xs: { px: SPACE.s6, py: SPACE.s6, uniform: true },
  sm: { px: SPACE.s8, py: SPACE.s8, uniform: true },
  compact: { px: SPACE.s10, py: SPACE.s10, uniform: true },
  tight: { px: SPACE.s10, py: SPACE.s10, uniform: true },
  inset: { px: SPACE.s11, py: SPACE.s11, uniform: true },
  md: { px: SPACE.s12, py: SPACE.s12, uniform: true },
  lg: { px: SPACE.s16, py: SPACE.s16, uniform: true },
  tile: { px: SPACE.s10, py: SPACE.s8, uniform: false, order: 'xy', afterGap: true },
  pill: { px: SPACE.s10, py: SPACE.s6, uniform: false, order: 'xy' },
  callout: { px: SPACE.s8, py: SPACE.s8, uniform: false, order: 'xy' },
  tall: { px: SPACE.s16, py: SPACE.s28, uniform: false, order: 'yx' },
  chip: { px: SPACE.s8, py: SPACE.s3, uniform: false, order: 'xy' },
  badge: { px: SPACE.s6, py: SPACE.s4, uniform: false, order: 'xy' },
};

const CARD_GAP_PX: Record<CardGap, number> = {
  none: SPACE.s0,
  xxs: SPACE.s2,
  tiny: SPACE.s3,
  xs: SPACE.s4,
  tight: SPACE.s5,
  sm: SPACE.s6,
  snug: SPACE.s7,
  compact: SPACE.s8,
  md: SPACE.s10,
  lg: SPACE.s14,
};

const CARD_BORDER_STYLE: Record<
  CardBorderKind,
  (el: NativeElement, width: number, color: Color) => NativeElement
> = {
  all: (el, width, color) => el.border(width).border_color(color),
  'accent-left': (el, _width, color) => el.border_l(RULE.accent).border_color(color),
};

const CARD_OPACITY_STATE: Record<CardOpacityKey, number | null> = {
  normal: null,
  dimmed: OPACITY.emphasisLow,
  disabled: OPACITY.disabledIcon,
};

function buildStackShell(
  options: CardOptions,
  surfaceStyle: CardSurfaceStyle,
  fullWidth: boolean,
  paddingSpec: CardPaddingSpec,
  gapPx: number,
  bgColor: Color | null,
  accentBar: boolean,
  borderWidth: number,
  borderColor: Color,
): NativeElement {
  let el = v_flex();
  if (options.id !== undefined) {
    el = el.id(options.id);
  }
  if (fullWidth) {
    el = el.w_full();
  }
  if (options.fixedHeight !== undefined) {
    el = el.h(options.fixedHeight).flex_none();
  }
  if (options.overflowHidden === true) {
    el = el.overflow_hidden();
  }
  if (options.minWidth !== undefined) {
    el = el.min_w(options.minWidth);
  }
  if (options.width !== undefined) {
    el = el.w(options.width);
  }
  if (options.flexNone === true) {
    el = el.flex_none();
  }
  if (options.grow === true) {
    el = el.flex_grow(1);
  }
  const order = surfaceStyle.shellOrder ?? 'default';
  if (order === 'default' || order === 'tray' || order === 'pad-gap-border-bg') {
    if (options.align === 'center') {
      el = el.items_center();
    }
    if (options.justify === 'center') {
      el = el.justify_center();
    }
  }
  const borderKind: CardBorderKind = accentBar ? 'accent-left' : 'all';
  if (order === 'tray' || order === 'bg-border-pad-gap-align') {
    if (bgColor !== null) {
      el = el.bg(bgColor);
    }
    el = CARD_BORDER_STYLE[borderKind](el, borderWidth, borderColor);
    el = applyCardPadding(el, paddingSpec);
    if (gapPx > SPACE.s0) {
      el = el.gap(gapPx);
    }
    if (order === 'bg-border-pad-gap-align' && options.align === 'center') {
      el = el.items_center();
    }
    return el;
  }
  if (order === 'pad-align-gap') {
    el = applyCardPadding(el, paddingSpec);
    if (options.align === 'center') {
      el = el.items_center();
    }
    if (gapPx > SPACE.s0) {
      el = el.gap(gapPx);
    }
    if (bgColor !== null) {
      el = el.bg(bgColor);
    }
    return CARD_BORDER_STYLE[borderKind](el, borderWidth, borderColor);
  }
  if (order === 'pad-gap-border-bg') {
    el = applyCardPadding(el, paddingSpec);
    if (gapPx > SPACE.s0) {
      el = el.gap(gapPx);
    }
    el = CARD_BORDER_STYLE[borderKind](el, borderWidth, borderColor);
    if (bgColor !== null) {
      el = el.bg(bgColor);
    }
    return el;
  }
  if (paddingSpec.afterGap === true) {
    if (gapPx > SPACE.s0) {
      el = el.gap(gapPx);
    }
    el = applyCardPadding(el, paddingSpec);
  } else {
    el = applyCardPadding(el, paddingSpec);
    if (gapPx > SPACE.s0) {
      el = el.gap(gapPx);
    }
  }
  if (bgColor !== null) {
    el = el.bg(bgColor);
  }
  return CARD_BORDER_STYLE[borderKind](el, borderWidth, borderColor);
}

function buildInlineShell(
  options: CardOptions,
  surfaceStyle: CardSurfaceStyle,
  paddingSpec: CardPaddingSpec,
  gapPx: number,
  bgColor: Color | null,
  accentBar: boolean,
  borderColor: Color,
): NativeElement {
  let el = h_flex();
  if (options.id !== undefined) {
    el = el.id(options.id);
  }
  el = applyCardPadding(el, paddingSpec);
  if (surfaceStyle.shellOrder === 'pad-align-gap') {
    el = el.items_center();
    if (gapPx > SPACE.s0) {
      el = el.gap(gapPx);
    }
  } else {
    if (gapPx > SPACE.s0) {
      el = el.gap(gapPx);
    }
    el = el.items_center();
  }
  if (bgColor !== null) {
    el = el.bg(bgColor);
  }
  return CARD_BORDER_STYLE[accentBar ? 'accent-left' : 'all'](el, RULE.hairline, borderColor);
}

function applyCardOpacity<E extends NativeElement>(
  el: E,
  opacity: number | null,
  fade: CardFade | undefined,
): E {
  if (fade !== undefined) {
    return el.when(fade.active, (node) => node.opacity(fade.opacity));
  }
  return opacity !== null ? el.opacity(opacity) : el;
}

function applyCardHover<E extends NativeElement>(
  el: E,
  t: UiTokens,
  surfaceStyle: CardSurfaceStyle,
  toneStyle: CardToneStyle,
  tone: CardTone,
  selected: boolean,
  accentBar: boolean,
): E {
  const hoverBg = selected ? surfaceStyle.selectedHoverBg(t) : surfaceStyle.hoverBg(t);
  const hoverBorder =
    surfaceStyle.hoverBorderColor !== undefined
      ? surfaceStyle.hoverBorderColor(t)
      : selected && tone === 'neutral'
        ? t.cyan
        : toneStyle.hoverBorder(t);
  const showHoverBorder = !accentBar && surfaceStyle.hoverBorder;
  return el.hover((s) => {
    if (hoverBg === null) {
      return showHoverBorder ? s.border_color(hoverBorder) : s;
    }
    if (!showHoverBorder) {
      return s.bg(hoverBg);
    }
    return surfaceStyle.hoverBorderFirst === true
      ? s.border_color(hoverBorder).bg(hoverBg)
      : s.bg(hoverBg).border_color(hoverBorder);
  });
}

function applyCardPadding<E extends NativeElement>(el: E, spec: CardPaddingSpec): E {
  if (spec.uniform) {
    return spec.px > SPACE.s0 ? el.p(spec.px) : el;
  }
  let next = el;
  if (spec.order === 'yx') {
    if (spec.py > SPACE.s0) next = next.py(spec.py);
    if (spec.px > SPACE.s0) next = next.px(spec.px);
    return next;
  }
  if (spec.px > SPACE.s0) next = next.px(spec.px);
  if (spec.py > SPACE.s0) next = next.py(spec.py);
  return next;
}

function buildRowShell(
  options: CardOptions,
  fullWidth: boolean,
  paddingPx: number,
  gapPx: number,
  bgColor: Color | null,
  accentBar: boolean,
  borderColor: Color,
  interactive: boolean,
): NativeElement {
  let el = h_flex();
  if (options.id !== undefined) {
    el = el.id(options.id);
  }
  if (fullWidth) {
    el = el.w_full();
  }
  if (options.fixedHeight !== undefined) {
    el = el.h(options.fixedHeight).flex_none();
  }
  if (options.overflowHidden === true) {
    el = el.overflow_hidden();
  }
  if (options.minWidth !== undefined) {
    el = el.min_w(options.minWidth);
  }
  if (options.align === 'center') {
    el = el.items_center();
  }
  if (options.height !== undefined) {
    el = el.h(options.height).flex_none();
  }
  if (paddingPx > SPACE.s0) {
    el = el.px(paddingPx);
  }
  el = el.items_center().justify_between();
  if (gapPx > SPACE.s0) {
    el = el.gap(gapPx);
  }
  if (interactive) {
    el = el.cursor_pointer();
  }
  if (bgColor !== null) {
    el = el.bg(bgColor);
  }
  return CARD_BORDER_STYLE[accentBar ? 'accent-left' : 'all'](el, RULE.hairline, borderColor);
}

function mountCardZones(
  el: NativeElement,
  options: CardOptions,
  interactive: boolean,
): NativeElement {
  const headerZone = options.headerZone ?? null;
  const contentZone = options.contentZone ?? null;
  const footerZone = options.footerZone ?? null;
  const actionZone = options.actionZone ?? null;
  const guardedAction = actionZone !== null ? wrapActionZone(actionZone, interactive) : null;

  let next = el;
  if (headerZone !== null && guardedAction !== null) {
    next = next.child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(SPACE.s8)
        .child(div().min_w(SPACE.s0).flex_1().child(headerZone))
        .child(guardedAction),
    );
  } else if (headerZone !== null) {
    next = next.child(headerZone);
  }

  if (contentZone !== null) {
    next = next.child(contentZone);
  }

  if (options.itemZones !== undefined) {
    for (const zone of options.itemZones) {
      next = next.child(zone);
    }
  }

  if (footerZone !== null && headerZone === null && guardedAction !== null) {
    next = next.child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(SPACE.s8)
        .child(div().min_w(SPACE.s0).flex_1().child(footerZone))
        .child(guardedAction),
    );
  } else if (footerZone !== null) {
    next = next.child(footerZone);
  } else if (headerZone === null && guardedAction !== null) {
    next = next.child(guardedAction);
  }
  return next;
}

function resolveOpacityKey(disabled: boolean, dimmed: boolean): CardOpacityKey {
  if (disabled) return 'disabled';
  if (dimmed) return 'dimmed';
  return 'normal';
}

function resolveBorderColor(
  t: UiTokens,
  surfaceStyle: CardSurfaceStyle,
  toneStyle: CardToneStyle,
  tone: CardTone,
  selected: boolean,
  disabled: boolean,
): Color {
  if (disabled) return t.hairline;
  if (selected && surfaceStyle.selectedOverridesTone) return t.cyan;
  if (tone !== 'neutral') return toneStyle.border(t);
  if (selected) return t.cyan;
  return toneStyle.border(t);
}

function stopPropagation(_event: unknown, cx: Context): void {
  cx.stop_propagation();
}

function wrapActionZone(actionZone: NativeElement, guardBubble: boolean): NativeElement {
  const wrapper = h_flex().flex_none().items_center().gap(SPACE.s6);
  if (!guardBubble) {
    return wrapper.child(actionZone);
  }
  return wrapper.on_mouse_down('left', stopPropagation).on_click(stopPropagation).child(actionZone);
}
