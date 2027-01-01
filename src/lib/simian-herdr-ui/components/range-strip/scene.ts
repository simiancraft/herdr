/**
 * Kitchen-sink catalogue scenes for `range-strip`: a frame at the end of a
 * week, one that is moved by its owner, and a strip with a gap.
 */

import type { TrendPoint } from '../../behaviors/trend-geometry.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderRangeStrip } from './range-strip.ts';

const WEEK = { min: 0, max: 168 };
const PERCENT = { min: 0, max: 100 };
const DAY = 24;
/** Fills and empties again, without a random number, so that every render looks the same. */
const TANK: readonly TrendPoint[] = Array.from({ length: WEEK.max + 1 }, (_unused, hour) => ({
  x: hour,
  y: 15 + ((hour * 11) % 78),
}));

const formatRange = (from: number, to: number): string =>
  `Hour ${Math.round(from)} to ${Math.round(to)}`;

export const RANGE_STRIP_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'range-strip',
  title: 'Range Strip',
  category: 'canvas-and-charts',
  summary: 'See a whole stretch in small and choose the part that is shown large.',
  parts: ['root', 'strip', 'frame'],
  scenes: [
    {
      id: 'range-strip-week',
      title: 'The last day of a week',
      description: 'Press or drag along the strip, or use the arrow keys, to move the frame.',
      render: (ctx) =>
        renderRangeStrip(ctx, {
          id: 'scene-range-strip-week',
          label: 'Day shown',
          domain: WEEK,
          yDomain: PERCENT,
          points: TANK,
          span: DAY,
          formatRange,
        }),
    },
    {
      id: 'range-strip-gap',
      title: 'A stretch that is not known',
      description: 'The hatched part was not recorded; the line stops there.',
      render: (ctx) =>
        renderRangeStrip(ctx, {
          id: 'scene-range-strip-gap',
          label: 'Day shown',
          domain: WEEK,
          yDomain: PERCENT,
          points: TANK,
          gaps: [{ from: 60, to: 84 }],
          span: DAY,
          defaultValue: 90,
          width: 360,
          formatRange,
        }),
    },
  ],
};
