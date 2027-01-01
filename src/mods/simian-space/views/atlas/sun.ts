import { type Color, div, type NativeElement, svg } from 'gpui-kit';
import { ART } from '../../model/assets.ts';

/** What a sun on the map measures, in pixels from side to side. */
export interface SunSize {
  /** The picture with the glow and the rays. */
  readonly glow: number;
  /** The bright disc in the middle. */
  readonly core: number;
  /** The ring when it is chosen. Names and buttons keep clear of it. */
  readonly ring: number;
}

/**
 * Herdr keeps every size of a picture for as long as it runs. So a sun has two sizes, and never one
 * that follows the zoom.
 */
const SUN_SIZES = {
  far: { glow: 36, core: 9, ring: 20 },
  near: { glow: 60, core: 15, ring: 28 },
} as const satisfies Record<string, SunSize>;

/** Below this zoom the map shows whole machines, and a sun is small. */
const NEAR_ZOOM = 0.36;

export function sunSize(zoom: number): SunSize {
  return zoom < NEAR_ZOOM ? SUN_SIZES.far : SUN_SIZES.near;
}

/** A small bright star with a soft glow and four fine rays, in the middle of a box. */
export function sunStar(
  { glow, core, ring }: SunSize,
  color: Color,
  light: Color,
): readonly NativeElement[] {
  const edge = (ring - glow) / 2;
  return [
    svg(ART.starGlow).absolute().left(edge).top(edge).size(glow).text_color(color),
    div().size(core).rounded_full().bg(light),
  ];
}
