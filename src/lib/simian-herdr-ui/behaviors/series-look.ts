/** How one series looks apart from the next: its color, its marker, and its dash. */

export type ChartSeriesColorKey =
  'series1' | 'series2' | 'series3' | 'series4' | 'series5' | 'series6';

export const CHART_SERIES_KEYS: readonly ChartSeriesColorKey[] = [
  'series1',
  'series2',
  'series3',
  'series4',
  'series5',
  'series6',
];

export const CHART_SERIES_MARKERS = ['●', '■', '▲', '◆', '✚', '★'] as const;

const CHART_SERIES_DASHES: ReadonlyArray<readonly number[] | undefined> = [
  undefined,
  [6, 3],
  [2, 2],
  [8, 3, 2, 3],
  [4, 4],
  [10, 3],
];

/** Maps any 0-based series index to a deterministic `KitTokens.colors.series1..6` key. */
export function resolveSeriesColorKey(seriesIndex: number): ChartSeriesColorKey {
  const safe = Math.abs(Math.trunc(seriesIndex)) % CHART_SERIES_KEYS.length;
  return CHART_SERIES_KEYS[safe] ?? 'series1';
}

/** Maps any 0-based series index to a grayscale-distinct point marker glyph. */
export function resolveSeriesMarker(seriesIndex: number): string {
  const safe = Math.abs(Math.trunc(seriesIndex)) % CHART_SERIES_MARKERS.length;
  return CHART_SERIES_MARKERS[safe] ?? '●';
}

/** Maps any 0-based series index to an optional stroke dash pattern for non-color distinction. */
export function resolveSeriesDashPattern(seriesIndex: number): readonly number[] | undefined {
  const safe = Math.abs(Math.trunc(seriesIndex)) % CHART_SERIES_DASHES.length;
  return CHART_SERIES_DASHES[safe];
}
