import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { applyKeyboardFocusMark } from '../ui/focus.ts';
import { iconWord } from '../ui/icon-word.ts';
import { OPACITY, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../ui/tokens.ts';

export type OrbitalTone =
  'working' | 'blocked' | 'done' | 'idle' | 'error' | 'muted' | 'subtle' | 'accent';

export interface OrbitalSlot {
  /** Optional horizontal offset in pixels; omit when `moonZone` is already positioned. */
  readonly left?: number | undefined;
  /** Optional vertical offset in pixels; omit when `moonZone` is already positioned. */
  readonly top?: number | undefined;
  /** Rendered moon element to mount on the ring. */
  readonly moonZone: NativeElement;
}

export interface OrbitalOverflowProps {
  /** Stable element id for hover, tooltips, and click handling. */
  id?: string | undefined;
  /** Primary count text (for example, "3 moons" or "+2"). */
  label: string;
  /** Optional count with its icon, drawn after `label` in the color of the pill. */
  badge?: { readonly icon: string; readonly text: string } | undefined;
  /** Tone for the pill text; defaults to 'muted'. */
  tone?: OrbitalTone | undefined;
  /** Optional hover tooltip copy. */
  tooltip?: string | undefined;
  /** Disables interaction and dims the pill when true. */
  disabled?: boolean | undefined;
  /** Renders the inset keyboard focus mark when true. */
  focused?: boolean | undefined;
  /** Optional click handler; clicks stop propagation when interactive. */
  onClick?: ((cx: Context) => void) | undefined;
}

export interface OrbitalRingProps {
  /** Square frame width and height in pixels. */
  frameSize: number;
  /** Centered orbit track diameter in pixels. */
  trackDiameter: number;
  /** Optional SVG orbit track asset path; omits to draw a 1 px circular track border. */
  orbitSrc?: string | undefined;
  /** Color tone for the orbit track; defaults to 'muted'. */
  tone?: OrbitalTone | undefined;
  /** Raises track opacity from resting (0.65) to emphasized (1.0) when true. */
  emphasized?: boolean | undefined;
  /** Pulses the SVG track opacity when true and `reducedMotion` is false. */
  pulsing?: boolean | undefined;
  /** Suppresses looping opacity motion when true. */
  reducedMotion?: boolean | undefined;
  /** Optional outer selection rim diameter in pixels, centered inside `frameSize`. */
  selectionRimDiameter?: number | undefined;
  /** Highlights the optional selection rim in cyan when true. */
  selected?: boolean | undefined;
  /** Maximum number of `slots` mounted on the ring; excess slots trigger overflow. */
  capacity?: number | undefined;
  /** Positioned moon zones to mount around the ring. */
  slots?: readonly OrbitalSlot[] | undefined;
  /** Optional existing frame element to mount layers directly onto with zero extra wrapper. */
  frameZone?: NativeElement | undefined;
  /** Optional center element mounted behind the orbit track when creating a standalone frame. */
  centerZone?: NativeElement | undefined;
  /** Optional badge zone mounted immediately after the orbit track and before orbiting moons. */
  badgeZone?: NativeElement | undefined;
  /** Optional custom bottom-right overflow element (takes precedence over `overflow`). */
  overflowZone?: NativeElement | undefined;
  /** Optional bottom-right moon summary or overflow pill specification. */
  overflow?: OrbitalOverflowProps | undefined;
}

type TrackEmphasis = 'default' | 'emphasized';

const ORBITAL_TONE_COLOR: Record<OrbitalTone, (t: UiTokens) => Color> = {
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  idle: (t) => t.idle,
  error: (t) => t.error,
  muted: (t) => t.textMuted,
  subtle: (t) => t.borderStrong,
  accent: (t) => t.cyan,
};

const ORBITAL_TRACK_OPACITY: Record<TrackEmphasis, number> = {
  default: OPACITY.ringSubtle,
  emphasized: OPACITY.full,
};

const PULSE_OPACITY_ANIMATION = {
  from: OPACITY.disabledIcon,
  to: OPACITY.full,
  period: 2600,
} as const;
const OVERFLOW_PILL_HEIGHT_PX = SPACE.s20 + SPACE.s1;

/**
 * Orbital ring primitive that draws a centered track, mounts up to `capacity` moon zones,
 * and renders an optional bottom-right overflow pill or zone.
 * Geometry coordinates are supplied by callers; this primitive performs no orbit math.
 */
export function orbitalRing(t: UiTokens, props: OrbitalRingProps): NativeElement {
  const tone: OrbitalTone = props.tone ?? 'muted';
  const trackColor = ORBITAL_TONE_COLOR[tone](t);
  const trackOpacity = ORBITAL_TRACK_OPACITY[props.emphasized === true ? 'emphasized' : 'default'];
  const pulsing = props.pulsing === true;
  const reducedMotion = props.reducedMotion === true;
  const selected = props.selected === true;
  const slots = props.slots ?? [];
  const effectiveCapacity =
    props.capacity !== undefined ? Math.max(0, Math.floor(props.capacity)) : slots.length;
  const visibleSlots = slots.slice(0, effectiveCapacity);
  const hiddenCount = Math.max(0, slots.length - visibleSlots.length);

  const trackOffset = (props.frameSize - props.trackDiameter) / 2;
  let trackElement: NativeElement;
  if (props.orbitSrc !== undefined) {
    trackElement = svg(props.orbitSrc)
      .size(props.trackDiameter)
      .absolute()
      .left(trackOffset)
      .top(trackOffset)
      .text_color(trackColor)
      .opacity(trackOpacity);
    if (!reducedMotion && pulsing) {
      trackElement.loop('opacity', PULSE_OPACITY_ANIMATION);
    }
  } else {
    trackElement = div()
      .absolute()
      .top(trackOffset)
      .left(trackOffset)
      .size(props.trackDiameter)
      .rounded(props.trackDiameter / 2)
      .border(RULE.hairline)
      .border_color(trackColor);
  }

  let frame: NativeElement;
  if (props.frameZone !== undefined) {
    frame = props.frameZone;
  } else {
    frame = div().relative().size(props.frameSize).flex_none();
    if (props.centerZone !== undefined) {
      frame.child(props.centerZone);
    }
  }

  if (props.selectionRimDiameter !== undefined) {
    const rim = props.selectionRimDiameter;
    const rimOffset = (props.frameSize - rim) / 2;
    frame.child(
      div()
        .absolute()
        .left(rimOffset)
        .top(rimOffset)
        .size(rim)
        .rounded(rim / 2)
        .border(RULE.strong)
        .border_color(selected ? t.cyan : t.transparent),
    );
  }

  frame.child(trackElement);

  if (props.badgeZone !== undefined) {
    frame.child(props.badgeZone);
  }

  for (const slot of visibleSlots) {
    const placedMoon =
      slot.left !== undefined && slot.top !== undefined
        ? slot.moonZone.absolute().left(slot.left).top(slot.top)
        : slot.moonZone;
    frame.child(placedMoon);
  }

  if (props.overflowZone !== undefined) {
    frame.child(props.overflowZone.absolute().bottom(SPACE.s0).right(SPACE.s0));
  } else if (props.overflow !== undefined) {
    frame.child(renderOverflowPill(t, props.overflow));
  } else if (hiddenCount > 0) {
    frame.child(renderOverflowPill(t, { label: `+${hiddenCount}`, tone: 'muted' }));
  }

  return frame;
}

function renderOverflowPill(t: UiTokens, props: OrbitalOverflowProps): NativeElement {
  const tone: OrbitalTone = props.tone ?? 'muted';
  const disabled = props.disabled === true;
  const focused = props.focused === true;
  const onClick = props.onClick;
  const interactive = !disabled && onClick !== undefined;

  const pill = h_flex();
  if (props.id !== undefined) pill.id(props.id);
  pill
    .absolute()
    .bottom(SPACE.s0)
    .right(SPACE.s0)
    .px(SPACE.s5)
    .h(OVERFLOW_PILL_HEIGHT_PX)
    .bg(t.panelDenseBg)
    .items_center()
    .gap(SPACE.s4)
    .text_size(TEXT_SIZE.caption)
    .text_color(ORBITAL_TONE_COLOR[tone](t));

  if (props.tooltip !== undefined && props.tooltip.length > 0) {
    pill.tooltip(props.tooltip);
  }
  pill.child(props.label);
  if (props.badge !== undefined) {
    pill.child(
      iconWord({
        icon: props.badge.icon,
        word: props.badge.text,
        color: ORBITAL_TONE_COLOR[tone](t),
      }),
    );
  }
  if (disabled) {
    pill.opacity(OPACITY.disabledIcon);
  }
  if (interactive) {
    pill.cursor_pointer().hover((s) => s.bg(t.hoverBg));
    onPressClick(pill, props.id ?? `orbital:${props.label}`, (_e, cx) => onClick(cx));
  }

  const marked = applyKeyboardFocusMark(
    pill,
    t,
    focused,
    onClick !== undefined ? 'button' : 'label',
  );
  // Keep bottom-right anchoring when the focus mark helper applies `.relative()`.
  return focused ? marked.absolute() : marked;
}
