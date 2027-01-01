/**
 * What `line-chart` and `area-chart` share besides the frame in
 * `chart-parts.ts`: both stand their values at points over a row of
 * categories. This is the plot box, how its categories are read, the lines
 * behind the values, and the axis labels and vertex markers over them.
 */

import type { NativeElement } from 'gpui-kit';
import type { VectorShapeSpec } from '../adapter/vector-canvas.ts';
import type {
  CartesianAxisTick,
  CartesianCategoryAnchor,
  CartesianDatumVertex,
} from '../behaviors/category-geometry.ts';
import type { ChartPlotBox } from '../behaviors/value-axis.ts';
import type { KitKeyEvent, KitPointerEvent } from '../primitive-types.ts';
import type { KitTokens } from '../skins/tokens.ts';
import {
  type ChartDatumMoves,
  type ChartNumberFormat,
  type ChartSeriesIdentity,
  chartGuides,
  chartPlotBox,
  handleChartDatumKey,
  pickSpread,
  renderLabelsBelow,
  renderSideLabels,
  renderVertexMarker,
  SIDEWAYS_STEPS,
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
const MAX_X_LABELS = 7;
const FULL_MARKER_CATEGORY_LIMIT = 16;

/** The moves that a plot asks of its chart. */
export interface PointChartReader {
  readonly stepActiveCategory: ChartDatumMoves['step'];
  readonly selectFirstCategory: ChartDatumMoves['first'];
  readonly selectLastCategory: ChartDatumMoves['last'];
  readonly clearActiveCategory: ChartDatumMoves['clear'];
  readonly selectCategoryFromPointer: (
    localX: number,
    reason: 'pointer-move' | 'pointer-press',
  ) => boolean;
}

/** Reads a category with the keys, and the one nearest to the pointer. */
export const POINT_CHART_PLOT_EVENTS = {
  keyDown: (
    event: KitKeyEvent,
    {
      state,
      api,
    }: {
      readonly state: { readonly hasData: boolean; readonly activeCategoryIndex: number | null };
      readonly api: PointChartReader;
    },
  ): void => {
    if (!state.hasData) return;
    handleChartDatumKey(event, state.activeCategoryIndex !== null, SIDEWAYS_STEPS, {
      step: api.stepActiveCategory,
      first: api.selectFirstCategory,
      last: api.selectLastCategory,
      clear: api.clearActiveCategory,
    });
  },
  pointerMove: (event: KitPointerEvent, { api }: { readonly api: PointChartReader }): void => {
    if (event.localX !== undefined) {
      api.selectCategoryFromPointer(event.localX, 'pointer-move');
    }
  },
  pointerDown: (event: KitPointerEvent, { api }: { readonly api: PointChartReader }): void => {
    if (event.localX !== undefined) {
      event.stopPropagation();
      api.selectCategoryFromPointer(event.localX, 'pointer-press');
    }
  },
} as const;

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
  return chartGuides({
    id,
    plotBox,
    valueAxis: 'y',
    ticks: yTicks.map(({ y }) => y),
    readingAt: activeCategoryIndex === null ? undefined : xAnchors[activeCategoryIndex]?.x,
    readingId: 'crosshair',
    tokens,
  });
}

/** Draws the labels of both axes and the markers on the vertices. */
export function renderPointChartOverlay(options: PointChartOverlayOptions): NativeElement[] {
  const { id, geometry, plotBox, surfaceWidth, activeCategoryIndex, showMarkers, format, tokens } =
    options;
  const ticks = geometry.yTicks.map(({ value, y }, index) => ({
    id: `${id}-ytick-${index}`,
    text: format(value),
    at: y,
  }));
  const categories = pickSpread(geometry.xAnchors, MAX_X_LABELS).map(({ index, label, x }) => ({
    id: `${id}-xlabel-${index}`,
    text: label,
    at: x,
    color: index === activeCategoryIndex ? tokens.colors.accent : undefined,
  }));
  const overlay = [
    ...renderSideLabels(ticks, Y_LABEL_WIDTH, tokens),
    ...renderLabelsBelow(categories, {
      plotBox,
      surfaceWidth,
      width: X_LABEL_WIDTH,
      ends: 'place',
      tokens,
    }),
  ];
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
