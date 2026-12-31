import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { applyKeyboardFocusMark } from '../ui/focus.ts';
import { CONTROL, OPACITY, RADIUS, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../ui/tokens.ts';

export type MoonTone = 'working' | 'blocked' | 'done' | 'idle' | 'error' | 'muted';

export type MoonAlertKind = 'none' | 'attention' | 'error';

export interface MoonBodyProps {
  /** Stable element id for hover, tooltips, and hit testing. */
  id?: string | undefined;
  /** Asset path for the moon's circular thumbnail artwork. */
  thumbSrc: string;
  /** Outer hit-circle diameter in pixels (inner disc insets by 6 px for the selection ring). */
  diameter: number;
  /** Visual tone controlling the inner status ring and corner badge fill. */
  tone: MoonTone;
  /** Optional corner alert badge ('attention' shows '!', 'error' shows '×'). */
  alertKind?: MoonAlertKind | undefined;
  /** Highlights the outer selection ring in cyan when true. */
  selected?: boolean | undefined;
  /** Disables pointer interaction and dims the moon when true. */
  disabled?: boolean | undefined;
  /** Renders the inset keyboard focus mark when true. */
  focused?: boolean | undefined;
  /** Optional hover tooltip text. */
  tooltip?: string | undefined;
  /** Optional absolute horizontal offset in pixels when mounted inside an orbital frame. */
  left?: number | undefined;
  /** Optional absolute vertical offset in pixels when mounted inside an orbital frame. */
  top?: number | undefined;
  /** Optional click handler; clicks stop propagation when interactive. */
  onClick?: ((cx: Context) => void) | undefined;
}

interface MoonAlertSpec {
  readonly borderWidth: number;
  readonly glyph: string | null;
}

const MOON_TONE_COLOR: Record<MoonTone, (t: UiTokens) => Color> = {
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  idle: (t) => t.idle,
  error: (t) => t.error,
  muted: (t) => t.textDim,
};

const MOON_ALERT_SPEC: Record<MoonAlertKind, MoonAlertSpec> = {
  none: { borderWidth: RULE.hairline, glyph: null },
  attention: { borderWidth: RULE.strong, glyph: '!' },
  error: { borderWidth: RULE.strong, glyph: '×' },
};

const MOON_RING_INSET_PX = SPACE.s6;
const MOON_MIN_INNER_DIAMETER_PX = SPACE.s4;
const MOON_MIN_THUMB_SIZE_PX = SPACE.s2;

/**
 * Circular body primitive for a single orbiting moon.
 * Renders the outer selection ring, inner thumbnail disc with status ring, and optional corner alert mark.
 */
export function moonBody(t: UiTokens, props: MoonBodyProps): NativeElement {
  const alertKind: MoonAlertKind = props.alertKind ?? 'none';
  const alertSpec = MOON_ALERT_SPEC[alertKind];
  const ringColor = MOON_TONE_COLOR[props.tone](t);
  const selected = props.selected === true;
  const disabled = props.disabled === true;
  const focused = props.focused === true;
  const onClick = props.onClick;
  const interactive = !disabled && onClick !== undefined;
  const hasPosition = props.left !== undefined && props.top !== undefined;

  const innerDiameter = Math.max(MOON_MIN_INNER_DIAMETER_PX, props.diameter - MOON_RING_INSET_PX);
  const thumbSize = Math.max(MOON_MIN_THUMB_SIZE_PX, innerDiameter - alertSpec.borderWidth * 2);

  const root = div();
  if (props.id !== undefined) root.id(props.id);
  if (hasPosition) {
    root
      .absolute()
      .left(props.left ?? SPACE.s0)
      .top(props.top ?? SPACE.s0);
  }
  root
    .size(props.diameter)
    .rounded(props.diameter / 2)
    .p(SPACE.s1)
    .border(RULE.strong)
    .border_color(selected ? t.cyan : t.transparent);

  if (disabled) {
    root.opacity(OPACITY.disabledIcon);
  }
  if (interactive) {
    root.cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg));
    onPressClick(root, props.id ?? `moon:${props.tooltip ?? props.diameter}`, (_e, cx) =>
      onClick(cx),
    );
  }
  if (props.tooltip !== undefined && props.tooltip.length > 0) {
    root.tooltip(props.tooltip);
  }

  root.child(
    div()
      .size(innerDiameter)
      .rounded(innerDiameter / 2)
      .bg(t.canvasBg)
      .border(alertSpec.borderWidth)
      .border_color(ringColor)
      .child(image(props.thumbSrc).size(thumbSize)),
  );

  if (alertSpec.glyph !== null) {
    root.child(
      div()
        .absolute()
        .right(-SPACE.s4)
        .top(-SPACE.s4)
        .size(CONTROL.alertBadgeSmSize)
        .rounded(RADIUS.indicatorSm)
        .bg(ringColor)
        .text_color(t.canvasBg)
        .flex()
        .items_center()
        .justify_center()
        .text_size(TEXT_SIZE.caption)
        .font_bold()
        .child(alertSpec.glyph),
    );
  }

  const marked = applyKeyboardFocusMark(
    root,
    t,
    focused,
    onClick !== undefined ? 'button' : 'image',
  );
  return focused && hasPosition ? marked.absolute() : marked;
}
