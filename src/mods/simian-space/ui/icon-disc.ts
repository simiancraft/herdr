import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';

interface IconDiscOptions {
  /** A path from `ICONS`. */
  readonly icon: string;
  /** The diameter; the icon takes 0.72 of it, so 14 px is the smallest disc that reads. */
  readonly side: number;
  readonly fill: Color;
  /** The color of the icon on the fill. */
  readonly ink: Color;
  /** What the sign says, for a screen reader, where no word stands beside it. */
  readonly spoken?: string | undefined;
}

const ICON_SHARE = 0.72;

/**
 * An icon on a filled disc: there is something for the person here. It stands alone on a picture,
 * at a planet, a moon, or a machine, and in a list beside signs of what runs by itself. Those, and
 * an icon beside any other word, are lines.
 */
export function iconDisc({ icon, side, fill, ink, spoken }: IconDiscOptions): NativeElement {
  const disc = div()
    .size(side)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded_full()
    .bg(fill)
    .child(
      svg(icon)
        .size(Math.round(side * ICON_SHARE))
        .flex_none()
        .text_color(ink),
    );
  return spoken === undefined ? disc : disc.accessibility_label(spoken);
}
