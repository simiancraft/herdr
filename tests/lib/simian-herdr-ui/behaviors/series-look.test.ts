import { describe, expect, test } from 'bun:test';
import {
  CHART_SERIES_KEYS,
  CHART_SERIES_MARKERS,
  resolveSeriesColorKey,
  resolveSeriesDashPattern,
  resolveSeriesMarker,
} from '../../../../src/lib/simian-herdr-ui/behaviors/series-look.ts';

describe('series-look', () => {
  test('six series have six colors and markers, and the seventh begins again', () => {
    expect(CHART_SERIES_KEYS.length).toBe(6);
    expect(CHART_SERIES_MARKERS.length).toBe(6);
    expect(resolveSeriesDashPattern(0)).toBeUndefined();
    expect(resolveSeriesDashPattern(1)).toEqual([6, 3]);

    const markers = new Set([0, 1, 2, 3, 4, 5].map(resolveSeriesMarker));
    expect(markers.size).toBe(6);
    expect(resolveSeriesColorKey(0)).toBe('series1');
    expect(resolveSeriesColorKey(5)).toBe('series6');
    expect(resolveSeriesColorKey(6)).toBe('series1');
  });
});
