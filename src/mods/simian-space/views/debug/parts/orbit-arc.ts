/**
 * Shared elliptical arc path builder for the Debug orbital ring stage and rate legend cards.
 */

import { PathBuilder } from 'gpui-kit';

const SOLID_ARC_STROKE_W = 1.25;
const DASHED_ARC_STROKE_W = 1.5;
const DASHED_ARC_PATTERN: readonly number[] = [5, 4];

/** Builds the back or front half-ellipse path for an orbital track. */
export function buildEllipseArc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  half: 'back' | 'front',
  dashed: boolean,
) {
  const builder = PathBuilder.stroke(dashed ? DASHED_ARC_STROKE_W : SOLID_ARC_STROKE_W);
  if (dashed) {
    builder.dash_array([...DASHED_ARC_PATTERN]);
  }
  return builder
    .move_to(cx - rx, cy)
    .arc_to(rx, ry, 0, false, half === 'back', cx + rx, cy)
    .build();
}
