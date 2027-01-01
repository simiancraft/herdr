/** The mark of one line of a chart, drawn on its own beside a name or in a row of marks. */

import type { NativeElement } from 'gpui-kit';
import { type ChartMark, markOutlines } from '../behaviors/mark-geometry.ts';
import type { KitTokens } from '../skins/tokens.ts';
import { renderVectorSurface, type VectorShapeSpec } from './vector-canvas.ts';

type MarkInk = KitTokens['colors']['canvas'];

export interface ChartMarkOptions {
  readonly id: string;
  readonly mark: ChartMark;
  readonly color: MarkInk;
  /** What shows inside a hollow mark: the color behind it. */
  readonly behind: MarkInk;
  readonly size: number;
  readonly radius: number;
}

/** One entry per look, so that a render hands the host the same paths again. */
const shapesOf = new Map<string, readonly VectorShapeSpec[]>();

export function renderChartMark(options: ChartMarkOptions): NativeElement {
  return renderVectorSurface({
    id: options.id,
    width: options.size,
    height: options.size,
    shapes: markShapes(options),
    reusePaths: true,
  }).flex_none();
}

function markShapes(options: ChartMarkOptions): readonly VectorShapeSpec[] {
  const { mark, color, behind, size, radius } = options;
  const key = `${mark}/${color}/${behind}/${size}/${radius}`;
  let shapes = shapesOf.get(key);
  if (shapes === undefined) {
    shapes = markOutlines(mark, size / 2, size / 2, radius).map((outline, index) => ({
      id: `series-mark-${index}`,
      points: outline.points,
      closed: true,
      fill: outline.solid ? color : behind,
      ...(outline.solid ? {} : { strokeColor: color, strokeWidth: outline.border * radius }),
    }));
    shapesOf.set(key, shapes);
  }
  return shapes;
}
