import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, image } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { applyKeyboardFocusMark } from '../ui/focus.ts';
import { CONTROL, OPACITY, RADIUS, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../ui/tokens.ts';
import { type OrbitalRingProps, orbitalRing } from './orbital.ts';

export type PlanetTone = 'working' | 'blocked' | 'done' | 'idle' | 'error' | 'muted';

export type PlanetAlertMark = 'none' | 'attention' | 'error' | 'unread';

export type PlanetOrbitalConfig = Omit<OrbitalRingProps, 'frameSize' | 'frameZone' | 'centerZone'>;

export interface PlanetBodyProps {
  /** Optional stable element id for tooltips, focus, or hit testing. */
  id?: string | undefined;
  /** Square frame width and height in pixels. */
  frameSize: number;
  /** Centered planet surface diameter in pixels. */
  diameter: number;
  /** Asset path for the planet surface sphere artwork. */
  surfaceSrc: string;
  /** Optional weather cloud layer asset path drawn at `diameter`. */
  cloudSrc?: string | undefined;
  /** Optional planetary ring artwork drawn at `diameter * 1.8`. */
  ringSrc?: string | undefined;
  /** Optional outer selection rim diameter in pixels, centered inside `frameSize`. */
  selectionRimDiameter?: number | undefined;
  /** Highlights the optional selection rim in cyan when true. */
  selected?: boolean | undefined;
  /** Top-left alert or unread marker kind; defaults to 'none'. */
  alertMark?: PlanetAlertMark | undefined;
  /** Status tone controlling the alert/unread marker fill color. */
  tone: PlanetTone;
  /**
   * Optional orbital ring specification mounted directly onto the planet frame with zero extra
   * wrapper elements (preserving exact track -> alert badge -> moons -> overflow layer order).
   */
  orbital?: PlanetOrbitalConfig | undefined;
  /** Optional standalone orbital overlay zone anchored over the planet frame. */
  orbitalZone?: NativeElement | undefined;
  /** Disables interaction and dims the planet frame when true. */
  disabled?: boolean | undefined;
  /** Renders the inset keyboard focus mark when true. */
  focused?: boolean | undefined;
  /** Optional hover tooltip copy. */
  tooltip?: string | undefined;
  /** Optional click handler; clicks stop propagation when interactive. */
  onClick?: ((cx: Context) => void) | undefined;
}

interface PlanetAlertSpec {
  readonly visible: boolean;
  readonly size: number;
  readonly glyph: string;
}

const PLANET_TONE_COLOR: Record<PlanetTone, (t: UiTokens) => Color> = {
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  idle: (t) => t.idle,
  error: (t) => t.error,
  muted: (t) => t.textDim,
};

const PLANET_ALERT_SPEC: Record<PlanetAlertMark, PlanetAlertSpec> = {
  none: { visible: false, size: SPACE.s0, glyph: '' },
  unread: { visible: true, size: CONTROL.unreadDotSize, glyph: '' },
  attention: { visible: true, size: CONTROL.alertBadgeSize, glyph: '!' },
  error: { visible: true, size: CONTROL.alertBadgeSize, glyph: '×' },
};

const RING_DIAMETER_MULTIPLIER = 1.8;

/**
 * Planet body primitive: layered surface, optional clouds, optional rings, optional zoom
 * selection rim, top-left alert/unread mark, and optional orbital ring mounted directly
 * onto the single frame container with zero extra wrapper elements.
 */
export function planetBody(t: UiTokens, props: PlanetBodyProps): NativeElement {
  const alertMark: PlanetAlertMark = props.alertMark ?? 'none';
  const alertSpec = PLANET_ALERT_SPEC[alertMark];
  const accent = PLANET_TONE_COLOR[props.tone](t);
  const selected = props.selected === true;
  const disabled = props.disabled === true;
  const onClick = props.onClick;
  const interactive = !disabled && onClick !== undefined;

  const frame = div();
  if (props.id !== undefined) frame.id(props.id);
  frame.relative().size(props.frameSize).flex_none();

  if (disabled) {
    frame.opacity(OPACITY.disabledIcon);
  }
  if (interactive) {
    frame.cursor_pointer().hover((s) => s.bg(t.scrimHover));
    onPressClick(frame, props.id ?? `planet:${props.tooltip ?? props.diameter}`, (_e, cx) =>
      onClick(cx),
    );
  }
  if (props.tooltip !== undefined && props.tooltip.length > 0) {
    frame.tooltip(props.tooltip);
  }

  frame.child(centeredArt(props.surfaceSrc, props.diameter, props.frameSize));
  if (props.cloudSrc !== undefined) {
    frame.child(centeredArt(props.cloudSrc, props.diameter, props.frameSize));
  }
  if (props.ringSrc !== undefined) {
    frame.child(
      centeredArt(props.ringSrc, props.diameter * RING_DIAMETER_MULTIPLIER, props.frameSize),
    );
  }
  if (props.selectionRimDiameter !== undefined) {
    const rim = props.selectionRimDiameter;
    const offset = (props.frameSize - rim) / 2;
    frame.child(
      div()
        .absolute()
        .left(offset)
        .top(offset)
        .size(rim)
        .rounded(rim / 2)
        .border(RULE.strong)
        .border_color(selected ? t.cyan : t.transparent),
    );
  }

  const alertBadge = alertSpec.visible ? renderAlertBadge(t, accent, alertSpec) : undefined;

  if (props.orbital !== undefined) {
    orbitalRing(t, {
      ...props.orbital,
      frameSize: props.frameSize,
      frameZone: frame,
      badgeZone: props.orbital.badgeZone ?? alertBadge,
    });
  } else {
    if (alertBadge !== undefined) {
      frame.child(alertBadge);
    }
    if (props.orbitalZone !== undefined) {
      frame.child(props.orbitalZone.absolute().inset_0());
    }
  }

  return applyKeyboardFocusMark(
    frame,
    t,
    props.focused === true,
    onClick !== undefined ? 'button' : 'image',
  );
}

function centeredArt(path: string, width: number, frameSize: number): NativeElement {
  const offset = (frameSize - width) / 2;
  return image(path).size(width).absolute().top(offset).left(offset);
}

function renderAlertBadge(t: UiTokens, accent: Color, spec: PlanetAlertSpec): NativeElement {
  return div()
    .absolute()
    .top(SPACE.s5)
    .left(SPACE.s5)
    .size(spec.size)
    .rounded(RADIUS.indicator)
    .bg(accent)
    .flex()
    .items_center()
    .justify_center()
    .text_size(TEXT_SIZE.subhead)
    .font_bold()
    .text_color(t.canvasBg)
    .child(spec.glyph);
}
