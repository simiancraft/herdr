/** The mark of one line of a chart, in its color, beside a name. */

import type { NativeElement } from 'gpui-kit';
import {
  renderVectorSurface,
  type VectorShapeSpec,
} from '../../../../../lib/simian-herdr-ui/adapter/vector-canvas.ts';
import {
  type ChartMark,
  markOutlines,
} from '../../../../../lib/simian-herdr-ui/behaviors/mark-geometry.ts';
import type { UiTokens } from '../../../ui/tokens.ts';

const SIZE = 12;
const RADIUS = 4.5;

/** One entry per mark and color, so that a render hands the host the same paths again. */
const shapesOf = new Map<string, readonly VectorShapeSpec[]>();

export function seriesMark(
  t: UiTokens,
  id: string,
  mark: ChartMark,
  color: `#${string}`,
): NativeElement {
  return renderVectorSurface({
    id,
    width: SIZE,
    height: SIZE,
    shapes: markShapes(mark, color, t.canvasBg),
    reusePaths: true,
  }).flex_none();
}

function markShapes(
  mark: ChartMark,
  color: `#${string}`,
  hollow: UiTokens['canvasBg'],
): readonly VectorShapeSpec[] {
  const key = `${mark}/${color}/${hollow}`;
  let shapes = shapesOf.get(key);
  if (shapes === undefined) {
    shapes = markOutlines(mark, SIZE / 2, SIZE / 2, RADIUS).map((outline, index) => ({
      id: `series-mark-${index}`,
      points: outline.points,
      closed: true,
      fill: outline.solid ? color : hollow,
      ...(outline.solid ? {} : { strokeColor: color, strokeWidth: outline.border * RADIUS }),
    }));
    shapesOf.set(key, shapes);
  }
  return shapes;
}
