/**
 * What `line-chart` and `area-chart` share besides the frame in
 * `chart-parts.ts`: both stand their values at points over a row of
 * categories. This is the plot box, the lines behind the values, and the axis
 * labels and vertex markers over them.
 */

import type { NativeElement } from 'gpui-kit';
import type { VectorShapeSpec } from '../adapter/vector-canvas.ts';
import type {
  CartesianAxisTick,
  CartesianCategoryAnchor,
  CartesianDatumVertex,
  ChartPlotBox,
} from '../behaviors/chart-geometry.ts';
import type { KitTokens } from '../skins/tokens.ts';
import {
  type ChartNumberFormat,
  type ChartSeriesIdentity,
  chartPlotBox,
  pickSpread,
  renderChartAxisLabel,
  renderChartSideLabel,
  renderVertexMarker,
} from './chart-parts.ts';

export interface PointChartGeometry {
  readonly yTicks: readonly CartesianAxisTick[];
  readonly xAnchors: readonly CartesianCategoryAnchor[];
  readonly series: readonly (ChartSeriesIdentity & {
    readonly points: readonly CartesianDatumVertex[];
  })[];
}

export interface PointChartOverlayOptions {
  readonly id: string;
  readonly geometry: PointChartGeometry;
  readonly plotBox: ChartPlotBox;
  readonly surfaceWidth: number;
  readonly activeCategoryIndex: number | null;
  readonly showMarkers: boolean;
  readonly format: ChartNumberFormat;
  readonly tokens: KitTokens;
}

const PLOT_MARGINS = { left: 44, right: 12, top: 12, bottom: 24 } as const;
const Y_LABEL_WIDTH = 38;
const X_LABEL_WIDTH = 56;
const X_LABEL_GAP = 6;
const MAX_X_LABELS = 7;
const FULL_MARKER_CATEGORY_LIMIT = 16;
const CROSSHAIR_DASH: readonly number[] = [3, 3];

export function pointChartPlotBox(width: number, height: number): ChartPlotBox {
  return chartPlotBox(width, height, PLOT_MARGINS);
}

/** Makes the grid line of every tick and the crosshair at the active category. */
export function pointChartGuides(
  id: string,
  { yTicks, xAnchors }: PointChartGeometry,
  plotBox: ChartPlotBox,
  activeCategoryIndex: number | null,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const right = plotBox.x + plotBox.width;
  const strokeWidth = tokens.stroke.hairline;
  const shapes: VectorShapeSpec[] = yTicks.map(({ y }, index) => ({
    id: `${id}-grid-${index}`,
    points: [
      [plotBox.x, y],
      [right, y],
    ],
    strokeColor: tokens.colors.rule,
    strokeWidth,
  }));
  const active = activeCategoryIndex === null ? undefined : xAnchors[activeCategoryIndex];
  if (active !== undefined) {
    shapes.push({
      id: `${id}-crosshair`,
      points: [
        [active.x, plotBox.y],
        [active.x, plotBox.y + plotBox.height],
      ],
      strokeColor: tokens.colors.accent,
      strokeWidth,
      dashArray: CROSSHAIR_DASH,
    });
  }
  return shapes;
}

/** Draws the labels of both axes and the markers on the vertices. */
export function renderPointChartOverlay(options: PointChartOverlayOptions): NativeElement[] {
  const { id, geometry, activeCategoryIndex, showMarkers, format, tokens } = options;
  const overlay = geometry.yTicks.map(({ value, y }, index) =>
    renderChartSideLabel(
      { id: `${id}-ytick-${index}`, text: format(value), center: y, width: Y_LABEL_WIDTH },
      tokens,
    ),
  );
  overlay.push(...renderCategoryLabels(options));
  if (!showMarkers) return overlay;
  const showAll = geometry.xAnchors.length <= FULL_MARKER_CATEGORY_LIMIT;
  for (const series of geometry.series) {
    for (const vertex of selectMarkedVertices(series.points, showAll, activeCategoryIndex)) {
      const { categoryIndex } = vertex;
      const markerId = `${id}-marker-${series.id}-${categoryIndex}`;
      const active = categoryIndex === activeCategoryIndex;
      overlay.push(renderVertexMarker(markerId, vertex, series, active, tokens));
    }
  }
  return overlay;
}

/** Labels categories at the bottom; the first and the last stay inside the surface. */
function renderCategoryLabels(options: PointChartOverlayOptions): NativeElement[] {
  const { id, geometry, plotBox, surfaceWidth, activeCategoryIndex, tokens } = options;
  const anchors = pickSpread(geometry.xAnchors, MAX_X_LABELS);
  const top = plotBox.y + plotBox.height + X_LABEL_GAP;
  const maxLeft = Math.max(plotBox.x, surfaceWidth - X_LABEL_WIDTH);
  return anchors.map(({ index, label, x }, place) => {
    const align = place === 0 ? 'start' : place === anchors.length - 1 ? 'end' : 'center';
    const left =
      align === 'start' ? x : align === 'end' ? x - X_LABEL_WIDTH : x - X_LABEL_WIDTH / 2;
    return renderChartAxisLabel(
      {
        id: `${id}-xlabel-${index}`,
        text: label,
        left: Math.max(plotBox.x, Math.min(maxLeft, Math.round(left))),
        top,
        width: X_LABEL_WIDTH,
        align,
        color: index === activeCategoryIndex ? tokens.colors.accent : undefined,
      },
      tokens,
    );
  });
}

/** Marks every vertex of a short series, and only the ends and the active one of a long series. */
function selectMarkedVertices(
  points: readonly CartesianDatumVertex[],
  showAll: boolean,
  activeCategoryIndex: number | null,
): readonly CartesianDatumVertex[] {
  if (showAll || points.length <= 2) return points;
  const last = points.length - 1;
  return points.filter(
    ({ categoryIndex }, place) =>
      place === 0 || place === last || categoryIndex === activeCategoryIndex,
  );
}
