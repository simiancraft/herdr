import { h_flex, v_flex } from 'gpui-base';
import type { ClickEvent, Color, Context, NativeElement, Role } from 'gpui-kit';
import { div } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { OPACITY, RULE, SPACE } from './tokens.ts';

export type CardSurface = 'panel' | 'dense' | 'card' | 'scrim' | 'plate';

export type CardTone =
  | 'neutral'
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

export type CardPadding = 'none' | 'xs' | 'sm' | 'md' | 'lg';
export type CardGap = 'none' | 'xs' | 'sm' | 'md' | 'lg';

export interface CardOptions {
  id?: string | undefined;
  surface?: CardSurface | undefined;
  tone?: CardTone | undefined;
  accentBar?: boolean | undefined;
  padding?: CardPadding | undefined;
  gap?: CardGap | undefined;
  selected?: boolean | undefined;
  dimmed?: boolean | undefined;
  disabled?: boolean | undefined;
  focused?: boolean | undefined;
  role?: Role | undefined;
  tooltip?: string | undefined;
  headerZone?: NativeElement | null | undefined;
  contentZone?: NativeElement | null | undefined;
  footerZone?: NativeElement | null | undefined;
  actionZone?: NativeElement | null | undefined;
  onClick?: ((cx: Context, event: ClickEvent) => void) | undefined;
}

/**
 * Interactive selectable card with independent surface, tone, accent bar, spacing,
 * selection, dimming, disabled, and keyboard focus axes.
 */
export function card(t: UiTokens, options: CardOptions): NativeElement {
  const surface: CardSurface = options.surface ?? 'panel';
  const tone: CardTone = options.tone ?? 'neutral';
  const padding: CardPadding = options.padding ?? 'md';
  const gap: CardGap = options.gap ?? 'sm';
  const accentBar = options.accentBar === true;
  const selected = options.selected === true;
  const dimmed = options.dimmed === true;
  const disabled = options.disabled === true;
  const focused = options.focused === true;
  const interactive = options.onClick !== undefined && !disabled;

  const surfaceStyle = CARD_SURFACE_META[surface];
  const toneStyle = CARD_TONE_META[tone];
  const bgColor = selected ? t.cyanFill : surfaceStyle.bg(t);
  const borderColor = resolveBorderColor(t, toneStyle, tone, selected, disabled);
  const opacity = CARD_OPACITY_STATE[resolveOpacityKey(disabled, dimmed)];

  let el = v_flex().w_full().bg(bgColor);

  if (options.id !== undefined) {
    el = el.id(options.id);
  }

  const paddingPx = CARD_PADDING_PX[padding];
  if (paddingPx > SPACE.s0) {
    el = el.p(paddingPx);
  }

  const gapPx = CARD_GAP_PX[gap];
  if (gapPx > SPACE.s0) {
    el = el.gap(gapPx);
  }

  el = CARD_BORDER_STYLE[accentBar ? 'accent-left' : 'all'](el, borderColor);

  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }

  if (disabled) {
    el = el.disabled(true);
  }

  if (opacity !== null) {
    el = el.opacity(opacity);
  }

  if (interactive && options.onClick !== undefined) {
    const onClick = options.onClick;
    const hoverBg = selected ? t.cyanFill : surfaceStyle.hoverBg(t);
    const hoverBorder = selected && tone === 'neutral' ? t.cyan : toneStyle.hoverBorder(t);
    el = el
      .cursor_pointer()
      .hover((s) => (accentBar ? s.bg(hoverBg) : s.bg(hoverBg).border_color(hoverBorder)))
      .on_click((event, cx) => {
        cx.stop_propagation();
        onClick(cx, event);
      });
  }

  const headerZone = options.headerZone ?? null;
  const contentZone = options.contentZone ?? null;
  const footerZone = options.footerZone ?? null;
  const actionZone = options.actionZone ?? null;
  const guardedAction = actionZone !== null ? wrapActionZone(actionZone, interactive) : null;

  if (headerZone !== null && guardedAction !== null) {
    el = el.child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(SPACE.s8)
        .child(div().min_w(SPACE.s0).flex_1().child(headerZone))
        .child(guardedAction),
    );
  } else if (headerZone !== null) {
    el = el.child(headerZone);
  }

  if (contentZone !== null) {
    el = el.child(contentZone);
  }

  if (footerZone !== null && headerZone === null && guardedAction !== null) {
    el = el.child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(SPACE.s8)
        .child(div().min_w(SPACE.s0).flex_1().child(footerZone))
        .child(guardedAction),
    );
  } else if (footerZone !== null) {
    el = el.child(footerZone);
  } else if (headerZone === null && guardedAction !== null) {
    el = el.child(guardedAction);
  }

  const ariaRole: Role = options.role ?? (options.onClick !== undefined ? 'button' : 'region');
  return applyKeyboardFocusMark(el, t, focused, ariaRole);
}

interface CardSurfaceStyle {
  bg: (t: UiTokens) => Color;
  hoverBg: (t: UiTokens) => Color;
}

interface CardToneStyle {
  border: (t: UiTokens) => Color;
  hoverBorder: (t: UiTokens) => Color;
}

type CardBorderKind = 'all' | 'accent-left';
type CardOpacityKey = 'normal' | 'dimmed' | 'disabled';

const CARD_SURFACE_META: Record<CardSurface, CardSurfaceStyle> = {
  panel: { bg: (t) => t.panelBg, hoverBg: (t) => t.hoverBg },
  dense: { bg: (t) => t.panelDenseBg, hoverBg: (t) => t.hoverBg },
  card: { bg: (t) => t.cardBg, hoverBg: (t) => t.hoverBg },
  scrim: { bg: (t) => t.scrimCard, hoverBg: (t) => t.scrimCardHover },
  plate: { bg: (t) => t.scrimPlate, hoverBg: (t) => t.hoverBg },
};

const CARD_TONE_META: Record<CardTone, CardToneStyle> = {
  neutral: { border: (t) => t.hairline, hoverBorder: (t) => t.cyan },
  cyan: { border: (t) => t.cyan, hoverBorder: (t) => t.cyan },
  working: { border: (t) => t.working, hoverBorder: (t) => t.working },
  blocked: { border: (t) => t.blocked, hoverBorder: (t) => t.blocked },
  done: { border: (t) => t.done, hoverBorder: (t) => t.done },
  error: { border: (t) => t.error, hoverBorder: (t) => t.error },
  decision: { border: (t) => t.decision, hoverBorder: (t) => t.decision },
  family: { border: (t) => t.familyHighlight, hoverBorder: (t) => t.familyHighlight },
  discrepancy: { border: (t) => t.discrepancy, hoverBorder: (t) => t.discrepancy },
  flag: { border: (t) => t.cardFlag, hoverBorder: (t) => t.cardFlag },
  paused: { border: (t) => t.paused, hoverBorder: (t) => t.paused },
};

const CARD_PADDING_PX: Record<CardPadding, number> = {
  none: SPACE.s0,
  xs: SPACE.s6,
  sm: SPACE.s8,
  md: SPACE.s12,
  lg: SPACE.s16,
};

const CARD_GAP_PX: Record<CardGap, number> = {
  none: SPACE.s0,
  xs: SPACE.s4,
  sm: SPACE.s6,
  md: SPACE.s10,
  lg: SPACE.s14,
};

const CARD_BORDER_STYLE: Record<
  CardBorderKind,
  (el: NativeElement, color: Color) => NativeElement
> = {
  all: (el, color) => el.border(RULE.hairline).border_color(color),
  'accent-left': (el, color) => el.border_l(RULE.accent).border_color(color),
};

const CARD_OPACITY_STATE: Record<CardOpacityKey, number | null> = {
  normal: null,
  dimmed: OPACITY.emphasisLow,
  disabled: OPACITY.disabledIcon,
};

function resolveOpacityKey(disabled: boolean, dimmed: boolean): CardOpacityKey {
  if (disabled) return 'disabled';
  if (dimmed) return 'dimmed';
  return 'normal';
}

function resolveBorderColor(
  t: UiTokens,
  toneStyle: CardToneStyle,
  tone: CardTone,
  selected: boolean,
  disabled: boolean,
): Color {
  if (disabled) return t.hairline;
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
