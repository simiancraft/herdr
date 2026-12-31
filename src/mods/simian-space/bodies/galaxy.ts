import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, image, svg } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { applyKeyboardFocusMark } from '../ui/focus.ts';
import { OPACITY, type UiTokens } from '../ui/tokens.ts';

export type GalaxyTone = 'working' | 'blocked' | 'done' | 'idle' | 'error' | 'muted';

export interface GalaxyBodyProps {
  /** Optional stable element id for tooltips, focus, or hit testing. */
  id?: string | undefined;
  /** Square disc diameter in pixels. */
  diameter: number;
  /** Asset path for the galaxy or star disc artwork. */
  discSrc: string;
  /** Optional SVG perimeter ring asset path layered across the full disc. */
  orbitSrc?: string | undefined;
  /** Resting ring color tone when not selected; defaults to 'muted'. */
  tone?: GalaxyTone | undefined;
  /** Highlights the perimeter ring in cyan at elevated opacity when true. */
  selected?: boolean | undefined;
  /** Dims the disc artwork to 0.32 opacity when true (for example, unreachable hosts). */
  dimmed?: boolean | undefined;
  /** Disables pointer interaction and dims the container when true. */
  disabled?: boolean | undefined;
  /** Renders the inset keyboard focus mark when true. */
  focused?: boolean | undefined;
  /** Optional hover tooltip copy. */
  tooltip?: string | undefined;
  /** Optional named overlay zone anchored over the disc. */
  overlayZone?: NativeElement | undefined;
  /** Optional click handler; clicks stop propagation when interactive. */
  onClick?: ((cx: Context) => void) | undefined;
}

type GalaxyDiscState = 'default' | 'dimmed';
type GalaxyRingState = 'default' | 'selected';

const GALAXY_TONE_COLOR: Record<GalaxyTone, (t: UiTokens) => Color> = {
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  idle: (t) => t.idle,
  error: (t) => t.error,
  muted: (t) => t.textMuted,
};

const GALAXY_DISC_OPACITY: Record<GalaxyDiscState, number> = {
  default: OPACITY.full,
  dimmed: OPACITY.dimmed,
};

const GALAXY_RING_OPACITY: Record<GalaxyRingState, number> = {
  default: OPACITY.ringIdle,
  selected: OPACITY.ringActive,
};

/**
 * Galaxy disc visualization primitive: full-bleed disc artwork with optional perimeter
 * orbit ring, dimmed state, selection highlight, focus mark, and overlay zone.
 */
export function galaxyBody(t: UiTokens, props: GalaxyBodyProps): NativeElement {
  const tone: GalaxyTone = props.tone ?? 'muted';
  const selected = props.selected === true;
  const dimmed = props.dimmed === true;
  const disabled = props.disabled === true;
  const onClick = props.onClick;
  const interactive = !disabled && onClick !== undefined;

  const discOpacity = GALAXY_DISC_OPACITY[dimmed ? 'dimmed' : 'default'];
  const ringColor = selected ? t.cyan : GALAXY_TONE_COLOR[tone](t);
  const ringOpacity = GALAXY_RING_OPACITY[selected ? 'selected' : 'default'];

  const disc = div();
  if (props.id !== undefined) disc.id(props.id);
  disc.relative().size(props.diameter).flex_none();

  if (disabled) {
    disc.opacity(OPACITY.disabledIcon);
  }
  if (interactive) {
    disc.cursor_pointer().hover((s) => s.bg(t.scrimHover));
    onPressClick(disc, props.id ?? `galaxy:${props.tooltip ?? props.diameter}`, (_e, cx) =>
      onClick(cx),
    );
  }
  if (props.tooltip !== undefined && props.tooltip.length > 0) {
    disc.tooltip(props.tooltip);
  }

  disc.child(image(props.discSrc).size(props.diameter).opacity(discOpacity));

  if (props.orbitSrc !== undefined) {
    disc.child(
      svg(props.orbitSrc)
        .absolute()
        .inset_0()
        .size(props.diameter)
        .text_color(ringColor)
        .opacity(ringOpacity),
    );
  }

  if (props.overlayZone !== undefined) {
    disc.child(props.overlayZone.absolute().inset_0());
  }

  return applyKeyboardFocusMark(
    disc,
    t,
    props.focused === true,
    onClick !== undefined ? 'button' : 'image',
  );
}
