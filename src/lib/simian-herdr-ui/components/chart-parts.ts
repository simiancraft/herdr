/**
 * What every chart needs besides its own drawing: sizes and the plot box, the
 * position a reader is at, the arrow keys that move it, the spoken label,
 * thinned axis labels, the legend row, kept geometry, and plain numbers.
 *
 * Used by `trend-chart` and `tick-strip`. The older charts (`line-chart`,
 * `area-chart`, `bar-chart`, and `pie-chart`) each hold private copies of the
 * same helpers; the functions here follow them closely, so that those copies
 * can be replaced one by one.
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type RenderPartOptions, renderPart } from '../adapter/render-part.ts';
import type { VectorShapeSpec } from '../adapter/vector-canvas.ts';
import type { ChartPlotBox } from '../behaviors/chart-geometry.ts';
import {
  computeHatchLines,
  type TrendGapBand,
  type TrendPixel,
} from '../behaviors/trend-geometry.ts';
import type { HandledKey } from '../roles.ts';
import { type KitTokens, READOUT_FONT } from '../skins/tokens.ts';

export interface ChartMargins {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The moves of a reader along a chart. Each returns whether anything changed. */
export interface ChartReadingMoves {
  readonly step: (delta: number) => boolean;
  readonly first: () => boolean;
  readonly last: () => boolean;
  readonly clear: () => boolean;
}

export interface ChartAxisLabel {
  readonly id: string;
  readonly text: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly align: 'start' | 'center' | 'end';
}

export const CHART_READING_KEYS: readonly HandledKey[] = [
  'ArrowRight',
  'ArrowLeft',
  'Home',
  'End',
  'Escape',
];

export const CHART_AXIS_LABEL_HEIGHT = 14;

const HATCH_SPACING = 6;
const GAP_EDGE_DASH: readonly number[] = [3, 3];

/** Rounds a requested size and keeps it inside its limits; an unusable one gives the fallback. */
export function chartDimension(
  raw: number | undefined,
  fallback: number,
  min: number,
  max: number = Number.POSITIVE_INFINITY,
): number {
  if (raw === undefined || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

/** Returns the index of an item that exists, or `null` when nothing is read. */
export function chartIndex(index: number | null | undefined, count: number): number | null {
  if (index === null || index === undefined || !Number.isFinite(index) || count <= 0) return null;
  return Math.min(count - 1, Math.max(0, Math.trunc(index)));
}

/** The box between the margins, at least one pixel in each direction. */
export function chartPlotBox(width: number, height: number, margins: ChartMargins): ChartPlotBox {
  return {
    x: margins.left,
    y: margins.top,
    width: Math.max(1, width - margins.left - margins.right),
    height: Math.max(1, height - margins.top - margins.bottom),
  };
}

/** Builds the spoken label of a chart: its name, what it holds, and what is being read. */
export function describeChart(
  name: string,
  count: number,
  [one, many]: readonly [one: string, many: string],
  reading?: string | undefined,
): string {
  const holds = `${count} ${count === 1 ? one : many}`;
  return [name, holds, reading].filter((part) => part !== undefined && part !== '').join(', ');
}

/** Moves the reader with the arrow keys, Home, and End; Escape clears a reading and is left alone without one. */
export function handleChartReadingKey(
  event: { readonly key: string; readonly stopPropagation: () => void },
  reading: boolean,
  moves: ChartReadingMoves,
): void {
  if (event.key === 'ArrowRight') moves.step(1);
  else if (event.key === 'ArrowLeft') moves.step(-1);
  else if (event.key === 'Home') moves.first();
  else if (event.key === 'End') moves.last();
  else if (event.key === 'Escape' && reading) moves.clear();
  else return;
  event.stopPropagation();
}

/**
 * Keeps at most `maxCount` items with both ends: every second, every third, and
 * so on where that comes out even, otherwise as evenly as whole places allow.
 */
export function pickEvenly<Item>(items: readonly Item[], maxCount: number): readonly Item[] {
  if (items.length <= maxCount) return items;
  const slots = Math.max(2, Math.floor(maxCount));
  const last = items.length - 1;
  for (let step = 2; last / step + 1 >= slots / 2; step += 1) {
    if (last % step === 0 && last / step + 1 <= slots) {
      return items.filter((_item, index) => index % step === 0);
    }
  }
  const picked = new Set<number>();
  for (let i = 0; i < slots; i += 1) picked.add(Math.round((i * last) / (slots - 1)));
  return items.filter((_item, index) => picked.has(index));
}

/**
 * Keeps the last value built for a key, so geometry and vector paths are made
 * again only when something in the key changed. Keys compare item by item.
 */
export function createChartMemo<Value extends object>(): (
  key: readonly unknown[],
  build: () => Value,
) => Value {
  let lastKey: readonly unknown[] = [];
  let value: Value | null = null;
  return (key, build) => {
    if (
      value === null ||
      key.length !== lastKey.length ||
      key.some((item, index) => item !== lastKey[index])
    ) {
      value = build();
      lastKey = key;
    }
    return value;
  };
}

/** Writes a number with at most two decimals. */
export function formatChartNumber(value: number): string {
  return String(Number.isInteger(value) ? value : Math.round(value * 100) / 100);
}

/** Makes one shape of all polylines with the same look, and none without a polyline. */
export function polylineShapes(
  id: string,
  polylines: readonly (readonly TrendPixel[])[],
  look: Pick<VectorShapeSpec, 'strokeColor' | 'strokeOpacity' | 'strokeWidth' | 'dashArray'>,
): VectorShapeSpec[] {
  const [points, ...moreLines] = polylines;
  return points === undefined ? [] : [{ id, points, moreLines, ...look }];
}

/** Hatches the stretches of an axis about which nothing is known. */
export function gapShapes(
  id: string,
  bands: readonly TrendGapBand[],
  top: number,
  bottom: number,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const strokeWidth = tokens.stroke.hairline;
  return [
    ...polylineShapes(
      `${id}-hatch`,
      bands.flatMap(({ left, right }) =>
        computeHatchLines(left, right, top, bottom, HATCH_SPACING),
      ),
      { strokeColor: tokens.colors.rule, strokeWidth },
    ),
    ...polylineShapes(
      `${id}-edges`,
      bands.flatMap(({ left, right }) =>
        [left, right].map((x): readonly TrendPixel[] => [
          [x, top],
          [x, bottom],
        ]),
      ),
      { strokeColor: tokens.colors.muted, strokeWidth, dashArray: GAP_EDGE_DASH },
    ),
  ];
}

/** Draws one word beside an axis. */
export function renderChartAxisLabel(label: ChartAxisLabel, tokens: KitTokens): NativeElement {
  const el = h_flex()
    .id(label.id)
    .absolute()
    .left(Math.round(label.left))
    .top(Math.round(label.top))
    .w(Math.round(label.width))
    .h(CHART_AXIS_LABEL_HEIGHT)
    .items_center()
    .font_family(READOUT_FONT)
    .text_size(tokens.fontSize.xs)
    .line_height(`${tokens.lineHeight.tight}px`)
    .text_color(tokens.colors.muted);
  if (label.align === 'start') el.justify_start();
  else if (label.align === 'end') el.justify_end();
  else el.justify_center();
  return el.child(label.text);
}

/** Lays the legend's items in a row that wraps. */
export function renderChartLegend(options: Omit<RenderPartOptions, 'container'>) {
  return renderPart({ ...options, container: 'row' })?.flex_wrap() ?? null;
}
