/**
 * Kitchen-sink catalogue scenes for `moment-rows`: two rows of a day with marks
 * of two looks, and a day with a gap and with several moments in one hour.
 */

import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type MomentRow, renderMomentRows } from './moment-rows.ts';

const DAY = { min: 0, max: 24 };
const TICKS = [0, 6, 12, 18, 24].map((value) => ({ value, label: `${value}:00` }));
const HOURS = Array.from({ length: 24 }, (_unused, hour) => hour + 0.5);

type Look = 'departed' | 'late';
type Times = readonly (readonly [id: string, x: number])[];

const DEPARTED: Times = [
  ['d1', 5.5],
  ['d2', 13.5],
  ['d3', 19.5],
];
const LATE: Times = [
  ['l1', 8.5],
  ['l2', 13.5],
];
const FERRIES: Times = [
  ['f1', 15.5],
  ['f2', 15.5],
  ['f3', 15.5],
  ['f4', 21.5],
];
const LATE_FERRIES: Times = Array.from(
  { length: 12 },
  (_unused, at) => [`g${at}`, at < 11 ? 15.5 : 16.5] as const,
);

const formatReading = (x: number): string => `Hour ${Math.floor(x)}`;

export const MOMENT_ROWS_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'moment-rows',
  title: 'Moment Rows',
  category: 'canvas-and-charts',
  summary: 'Mark what happened when, in a few named rows under a chart with the same axis.',
  parts: ['root', 'plot', 'rowLabel', 'count', 'guide'],
  scenes: [
    {
      id: 'moment-rows-day',
      title: 'Two rows of a day',
      description: 'The shape tells the kind of a moment; the arrow keys read hour by hour.',
      render: (ctx) =>
        renderMomentRows(ctx, {
          id: 'scene-moment-rows-day',
          label: 'Trains',
          domain: DAY,
          ticks: TICKS,
          stops: HOURS,
          rows: [row(ctx, 'departed', 'On time', DEPARTED), row(ctx, 'late', 'Late', LATE)],
          formatReading,
        }),
    },
    {
      id: 'moment-rows-close',
      title: 'Several in one hour, and a gap',
      description: 'Moments at one place are counted; without room the count is the mark.',
      render: (ctx) =>
        renderMomentRows(ctx, {
          id: 'scene-moment-rows-close',
          label: 'Ferries',
          domain: DAY,
          ticks: TICKS,
          stops: HOURS,
          rows: [row(ctx, 'departed', 'On time', FERRIES), row(ctx, 'late', 'Late', LATE_FERRIES)],
          gaps: [{ from: 2, to: 9 }],
          width: 360,
          formatReading,
        }),
    },
  ],
};

function row(
  context: KitRenderContext | undefined,
  look: Look,
  label: string,
  times: Times,
): MomentRow {
  const { colors } = resolveRenderEnvironment(context).tokens;
  const looks = {
    departed: { mark: 'circle', color: colors.success },
    late: { mark: 'diamond-hollow', color: colors.warning },
  } as const;
  return { id: look, label, ...looks[look], moments: times.map(([id, x]) => ({ id, x })) };
}
