import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type AlertTone =
  'neutral' | 'cyan' | 'attention' | 'error' | 'decision' | 'family' | 'inspection' | 'paused';

export type AlertVariant = 'card' | 'strip' | 'accent-left';

export interface AlertOptions {
  id?: string | undefined;
  tone?: AlertTone | undefined;
  variant?: AlertVariant | undefined;
  icon?: string | undefined;
  glyph?: string | undefined;
  titleZone?: NativeElement | null | undefined;
  contentZone?: NativeElement | null | undefined;
  actionZone?: NativeElement | null | undefined;
  tooltip?: string | undefined;
  disabled?: boolean | undefined;
  focused?: boolean | undefined;
  onClick?: ((cx: Context) => void) | undefined;
}

/**
 * Domain-free notice surface covering banners, callouts, and status strips.
 * Tone and variant resolve through independent closed lookup tables.
 */
export function alert(t: UiTokens, options: AlertOptions): NativeElement {
  const tone: AlertTone = options.tone ?? 'neutral';
  const variant: AlertVariant = options.variant ?? 'card';
  const disabled = options.disabled === true;
  const focused = options.focused === true;
  const interactive = options.onClick !== undefined && !disabled;

  const toneStyle = ALERT_TONE_META[tone];
  const accentColor = disabled ? t.textDim : toneStyle.accent(t);
  const borderColor = disabled ? t.hairline : toneStyle.border(t);

  const titleZone = options.titleZone ?? null;
  const contentZone = options.contentZone ?? null;
  const actionZone = options.actionZone ?? null;
  const multiLine = titleZone !== null && contentZone !== null;

  let el = h_flex().w_full();
  if (options.id !== undefined) {
    el = el.id(options.id);
  }

  if (variant === 'strip') {
    el = el.flex_none().px(SPACE.s14).py(SPACE.s6).gap(SPACE.s10);
    el = multiLine ? el.items_start() : el.items_center();
    el = el.justify_between().bg(toneStyle.bg(t)).border_t(RULE.hairline).border_color(borderColor);
  } else {
    el = el.justify_between().bg(toneStyle.bg(t));
    el = multiLine ? el.items_start() : el.items_center();
    el = ALERT_VARIANT_APPLY[variant](el, borderColor);
  }

  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }

  if (disabled) {
    el = el.disabled(true).opacity(OPACITY.disabledIcon);
  }

  if (interactive && options.onClick !== undefined) {
    const onClick = options.onClick;
    el = el
      .cursor_pointer()
      .hover((s) => s.bg(t.hoverBg))
      .on_click((_event, cx) => {
        cx.stop_propagation();
        onClick(cx);
      });
  }

  const leadingMark = renderLeadingMark(options.icon, options.glyph, accentColor);
  const textBody = buildAlertBody(titleZone, contentZone);

  if (leadingMark !== null && textBody !== null) {
    el = el.child(
      h_flex()
        .flex_1()
        .min_w(SPACE.s0)
        .gap(SPACE.s8)
        .when(multiLine, (row) => row.items_start())
        .when(!multiLine, (row) => row.items_center())
        .child(leadingMark)
        .child(textBody),
    );
  } else if (leadingMark !== null) {
    el = el.child(leadingMark);
  } else if (textBody !== null) {
    el = el.child(textBody);
  }

  if (actionZone !== null) {
    el = el.child(wrapAlertAction(actionZone, interactive));
  }

  return applyKeyboardFocusMark(el, t, focused, 'alert');
}

interface AlertToneStyle {
  bg: (t: UiTokens) => Color;
  border: (t: UiTokens) => Color;
  accent: (t: UiTokens) => Color;
}

const ALERT_TONE_META: Record<AlertTone, AlertToneStyle> = {
  neutral: {
    bg: (t) => t.panelDenseBg,
    border: (t) => t.borderStrong,
    accent: (t) => t.textMuted,
  },
  cyan: {
    bg: (t) => t.cyanFill,
    border: (t) => t.cyan,
    accent: (t) => t.cyan,
  },
  attention: {
    bg: (t) => t.blockedFill,
    border: (t) => t.blocked,
    accent: (t) => t.blocked,
  },
  error: {
    bg: (t) => t.errorFill,
    border: (t) => t.error,
    accent: (t) => t.error,
  },
  decision: {
    bg: (t) => t.decisionFill,
    border: (t) => t.decision,
    accent: (t) => t.decision,
  },
  family: {
    bg: (t) => t.familyFill,
    border: (t) => t.familyHighlight,
    accent: (t) => t.familyHighlight,
  },
  inspection: {
    bg: (t) => t.eventInspectionFill,
    border: (t) => t.eventInspection,
    accent: (t) => t.eventInspection,
  },
  paused: {
    bg: (t) => t.pausedFill,
    border: (t) => t.paused,
    accent: (t) => t.paused,
  },
};

const ALERT_VARIANT_APPLY: Record<
  AlertVariant,
  (el: NativeElement, borderColor: Color) => NativeElement
> = {
  card: (el, borderColor) =>
    el.px(SPACE.s12).py(SPACE.s8).gap(SPACE.s10).border(RULE.hairline).border_color(borderColor),
  strip: (el, borderColor) =>
    el
      .flex_none()
      .px(SPACE.s14)
      .py(SPACE.s6)
      .gap(SPACE.s10)
      .border_t(RULE.hairline)
      .border_color(borderColor),
  'accent-left': (el, borderColor) =>
    el.p(SPACE.s10).gap(SPACE.s8).border_l(RULE.accent).border_color(borderColor),
};

function renderLeadingMark(
  icon: string | undefined,
  glyph: string | undefined,
  accentColor: Color,
): NativeElement | null {
  if (icon !== undefined && icon.length > 0) {
    return svg(icon).size(ICON_SIZE.md).flex_none().text_color(accentColor);
  }
  if (glyph !== undefined && glyph.length > 0) {
    return div()
      .flex_none()
      .text_size(TEXT_SIZE.body)
      .font_semibold()
      .text_color(accentColor)
      .child(glyph);
  }
  return null;
}

function buildAlertBody(
  titleZone: NativeElement | null,
  contentZone: NativeElement | null,
): NativeElement | null {
  if (titleZone === null && contentZone === null) return null;
  if (titleZone === null && contentZone !== null) return contentZone;
  if (titleZone !== null && contentZone === null) return titleZone;
  const body = v_flex().flex_1().min_w(SPACE.s0).gap(SPACE.s4);
  if (titleZone !== null) {
    body.child(titleZone);
  }
  if (contentZone !== null) {
    body.child(contentZone);
  }
  return body;
}

function stopPropagation(_event: unknown, cx: Context): void {
  cx.stop_propagation();
}

function wrapAlertAction(actionZone: NativeElement, guardBubble: boolean): NativeElement {
  if (!guardBubble) {
    return actionZone;
  }
  return h_flex()
    .flex_none()
    .items_center()
    .gap(SPACE.s6)
    .on_mouse_down('left', stopPropagation)
    .on_click(stopPropagation)
    .child(actionZone);
}
