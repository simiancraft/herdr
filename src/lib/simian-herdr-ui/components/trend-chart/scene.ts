/**
 * Kitchen-sink catalogue scenes for `trend-chart`: a day with a gap, lines of
 * different length with a flag, fourteen lines, one line, a narrow chart with
 * its legend, and a chart without data.
 */

import type { Color } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { ChartMark } from '../../behaviors/mark-geometry.ts';
import type { TrendDash, TrendPoint } from '../../behaviors/trend-geometry.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTrendChart } from './trend-chart.ts';
import type { TrendLineInput, TrendTick } from './trend-plot.ts';

const DAY_START = 9;
const DAY_HOURS = 24;
const GAP = { from: 15, to: 17, label: '2h gap' };
const PUMPS: readonly { readonly label: string; readonly values: readonly number[] }[] = [
  {
    label: 'North pump',
    values: [
      21, 26, 20, 35, 48, 39, 43, 0, 27, 34, 40, 37, 45, 31, 28, 24, 30, 22, 35, 42, 38, 46, 31, 39,
      48,
    ],
  },
  {
    label: 'South pump',
    values: [
      14, 19, 12, 21, 34, 26, 22, 0, 39, 44, 35, 43, 32, 24, 17, 21, 12, 23, 52, 31, 24, 33, 40, 28,
      32,
    ],
  },
  {
    label: 'Return line',
    values: [
      5, 8, 17, 12, 18, 13, 10, 0, 12, 15, 22, 16, 26, 19, 12, 6, 9, 13, 17, 9, 15, 8, 17, 11, 9,
    ],
  },
];
const PUMP_MARKS: readonly ChartMark[] = ['circle', 'diamond', 'triangle-up'];
const PUMP_POINT_MARKS: readonly ChartMark[] = [
  'circle-hollow',
  'diamond-hollow',
  'triangle-up-hollow',
];
const EVERY_THREE_HOURS: readonly number[] = [9, 12, 15, 17, 18, 21, 24, 27, 30];

const HOUR_TICKS: readonly TrendTick[] = Array.from({ length: DAY_HOURS + 1 }, (_unused, hour) => ({
  value: DAY_START + hour,
  label: hour % 3 === 0 ? (hour === DAY_HOURS ? 'Now' : clock(DAY_START + hour)) : '',
}));

const PUMP_POINTS: readonly (readonly TrendPoint[])[] = PUMPS.map(({ values }) =>
  values
    .map((y, hour) => ({ x: DAY_START + hour, y }))
    .filter(({ x }) => x <= GAP.from || x >= GAP.to),
);

const GROWTHS: readonly {
  readonly label: string;
  readonly days: number;
  readonly total: number;
  readonly mark: ChartMark;
  readonly dash: TrendDash;
}[] = [
  { label: 'Amber kiln', days: 210, total: 384, mark: 'circle', dash: 'solid' },
  { label: 'Paper mill', days: 14, total: 90, mark: 'square', dash: 'solid' },
  { label: 'Salt works', days: 900, total: 190, mark: 'diamond', dash: 'long-dash' },
  { label: 'Glass shop', days: 145, total: 100, mark: 'triangle-up', dash: 'dotted' },
  { label: 'Rope walk', days: 175, total: 168, mark: 'ring', dash: 'dashed' },
];
const GROWTH_POINTS: readonly (readonly TrendPoint[])[] = GROWTHS.map(({ days, total }, index) =>
  Array.from({ length: Math.min(days, 260) + 1 }, (_unused, day) => ({
    x: day,
    y: Math.max(
      0,
      Math.round(total * (day / days) ** (1.1 + 0.2 * Math.sin(index)) + wave(day, index)),
    ),
  })),
);
const DAY_TICKS: readonly TrendTick[] = [0, 60, 120, 180, 240].map((value) => ({
  value,
  label: `${value}d`,
}));
const EVERY_TWO_WEEKS: readonly number[] = Array.from(
  { length: 14 },
  (_unused, index) => 14 * (index + 1),
);
const FLAG_DAY = 126;

const MANY_MARKS: readonly ChartMark[] = [
  'circle',
  'square',
  'diamond',
  'triangle-up',
  'triangle-down',
  'ring',
  'circle-hollow',
  'square-hollow',
  'diamond-hollow',
  'triangle-up-hollow',
  'triangle-down-hollow',
  'ring-hollow',
];
const MANY_DASHES: readonly TrendDash[] = ['solid', 'dashed', 'dotted', 'long-dash'];
const MANY_COUNT = 14;
const MANY_DAYS = 160;
const MANY_POINTS: readonly (readonly TrendPoint[])[] = Array.from(
  { length: MANY_COUNT },
  (_unused, line) =>
    Array.from({ length: MANY_DAYS }, (_point, day) => ({
      x: day,
      y: Math.round(20 + line * 4 + day * (0.1 + 0.04 * line) + 3 * wave(day, line)),
    })),
);
const WEEK_TICKS: readonly TrendTick[] = [0, 40, 80, 120, 159].map((value) => ({
  value,
  label: `Day ${value}`,
}));

/** The line pressed last in the scene with fourteen lines. */
let pickedLine = 'station-9';

export const TREND_CHART_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'trend-chart',
  title: 'Trend Chart',
  category: 'canvas-and-charts',
  summary: 'Compare lines over time and read all of them at one place.',
  parts: [
    'root',
    'plotFrame',
    'lineName',
    'lineText',
    'nameLabel',
    'endValue',
    'legend',
    'gapLabel',
    'guide',
    'event',
    'empty',
  ],
  scenes: [
    {
      id: 'trend-chart-day',
      title: 'A day with a gap',
      description:
        'Move over the chart to read all lines at one hour. Nothing is known in the gap.',
      render: (ctx) => {
        const colors = lineColors(ctx);
        return renderTrendChart(ctx, {
          id: 'scene-trend-chart-day',
          label: 'Minutes per hour',
          emptyLabel: 'No pump has run today.',
          width: 860,
          height: 190,
          domain: { min: DAY_START, max: DAY_START + DAY_HOURS },
          ticks: HOUR_TICKS,
          gaps: [GAP],
          grid: 'both',
          yDomain: { min: 0, max: 60 },
          defaultActiveX: 27,
          readingNote: () => 'Today',
          readingRanks: true,
          formatX: clock,
          formatValue: (value) => `${value}m`,
          formatAxis: String,
          lines: PUMPS.map(({ label }, index) => ({
            id: `pump-${index}`,
            label,
            points: PUMP_POINTS[index] ?? [],
            color: colors[index % colors.length] ?? colors[0],
            mark: PUMP_MARKS[index] ?? 'circle',
            dash: 'solid',
            emphasis: 'normal',
            area: true,
            pointMarks: { mark: PUMP_POINT_MARKS[index] ?? 'circle-hollow', at: EVERY_THREE_HOURS },
          })),
        });
      },
    },
    {
      id: 'trend-chart-age',
      title: 'Lines of different length',
      description:
        'Compare each line at the same age. One line goes on beyond the edge; hover the flag for its event.',
      render: (ctx) => {
        const colors = lineColors(ctx);
        return renderTrendChart(ctx, {
          id: 'scene-trend-chart-age',
          label: 'Orders finished by age',
          emptyLabel: 'No orders yet.',
          width: 760,
          height: 260,
          domain: { min: 0, max: 240 },
          ticks: DAY_TICKS,
          names: 'inside',
          readingNote: () => 'Orders',
          formatX: (day) => `Day ${day}`,
          events: [
            {
              x: FLAG_DAY,
              y: GROWTH_POINTS[0]?.[FLAG_DAY]?.y ?? 0,
              lineId: 'growth-0',
              label: 'New lead',
              detail: 'Overtakes Rope walk',
            },
          ],
          onLinePress: () => {},
          lines: GROWTHS.map(({ label, mark, dash }, index) => ({
            id: `growth-${index}`,
            label,
            points: GROWTH_POINTS[index] ?? [],
            color: colors[index % colors.length] ?? colors[0],
            mark,
            dash,
            emphasis: index === 0 ? 'strong' : 'normal',
            endValue: index === 0,
            pointMarks: index === 0 ? { mark: 'circle', at: EVERY_TWO_WEEKS } : undefined,
          })),
        });
      },
    },
    {
      id: 'trend-chart-many',
      title: 'Fourteen lines',
      description: 'Press a line, its name, or its row in the panel to bring it to the front.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return renderTrendChart(ctx, {
          id: 'scene-trend-chart-many',
          label: 'Readings by station',
          emptyLabel: 'No station has reported.',
          width: 760,
          height: 300,
          domain: { min: 0, max: MANY_DAYS - 1 },
          ticks: WEEK_TICKS,
          formatX: (day) => `Day ${day}`,
          onLinePress: (id) => {
            pickedLine = id;
          },
          lines: manyLines(tokens),
        });
      },
    },
    {
      id: 'trend-chart-one-line',
      title: 'One line',
      description: 'A single reading without neighbours stays visible as a point.',
      render: (ctx) =>
        renderTrendChart(ctx, {
          id: 'scene-trend-chart-one',
          label: 'Water level',
          emptyLabel: 'No level has been measured.',
          width: 560,
          height: 180,
          domain: { min: 0, max: 12 },
          ticks: [0, 3, 6, 9, 12].map((value) => ({ value, label: `Week ${value}` })),
          includeZero: false,
          formatX: (week) => `Week ${week}`,
          formatValue: (value) => `${value} m`,
          lines: [
            {
              id: 'level',
              label: 'Level',
              points: [4.1, 4.3, 4.2, null, 4.8, null, 4.6, 4.9, 5.3, 5.2, 5.6].map((y, x) => ({
                x,
                y,
              })),
              color: lineColors(ctx)[0],
              mark: 'circle',
              dash: 'solid',
              emphasis: 'strong',
              area: false,
            },
          ],
        }),
    },
    {
      id: 'trend-chart-narrow',
      title: 'Narrow',
      description: 'Below 520 px the names stand in a row under the chart.',
      render: (ctx) => {
        const colors = lineColors(ctx);
        return renderTrendChart(ctx, {
          id: 'scene-trend-chart-narrow',
          label: 'Minutes per hour, small',
          emptyLabel: 'No pump has run today.',
          width: 320,
          height: 180,
          domain: { min: DAY_START, max: DAY_START + DAY_HOURS },
          ticks: HOUR_TICKS,
          gaps: [GAP],
          formatX: clock,
          formatValue: (value) => `${value}m`,
          formatAxis: String,
          onLinePress: () => {},
          lines: PUMPS.map(({ label }, index) => ({
            id: `small-${index}`,
            label,
            points: PUMP_POINTS[index] ?? [],
            color: colors[index % colors.length] ?? colors[0],
            mark: PUMP_MARKS[index] ?? 'circle',
            dash: MANY_DASHES[index] ?? 'solid',
            emphasis: index === 0 ? 'strong' : 'normal',
          })),
        });
      },
    },
    {
      id: 'trend-chart-bounds',
      title: 'Lower bounds, read elsewhere',
      description:
        'A value of a partly measured hour says so. No panel opens; the caller shows the reading.',
      render: (ctx) =>
        renderTrendChart(ctx, {
          id: 'scene-trend-chart-bounds',
          label: 'Minutes per hour, partly measured',
          emptyLabel: 'No pump has run today.',
          width: 560,
          height: 180,
          domain: { min: DAY_START, max: DAY_START + DAY_HOURS },
          ticks: HOUR_TICKS,
          gaps: [GAP],
          reading: 'none',
          defaultActiveX: 27,
          formatX: clock,
          formatValue: (value) => `${value}m`,
          formatReading: (value, x, _lineId, place) =>
            x === DAY_START + DAY_HOURS
              ? `${place === 'name' ? '≥' : 'at least '}${value}m`
              : `${value}m`,
          lines: [
            {
              id: 'bounded',
              label: PUMPS[0]?.label ?? '',
              points: PUMP_POINTS[0] ?? [],
              color: lineColors(ctx)[0],
              mark: 'circle',
              dash: 'solid',
              emphasis: 'normal',
            },
          ],
        }),
    },
    {
      id: 'trend-chart-empty',
      title: 'Nothing to show',
      description: 'One sentence takes the place of the lines.',
      render: (ctx) =>
        renderTrendChart(ctx, {
          id: 'scene-trend-chart-empty',
          label: 'Orders finished by age',
          emptyLabel: 'No orders yet. The first one starts the line.',
          width: 560,
          height: 160,
          domain: { min: 0, max: 240 },
          ticks: DAY_TICKS,
          lines: [],
        }),
    },
  ],
};

function manyLines(tokens: KitTokens): readonly TrendLineInput[] {
  const colors = seriesColors(tokens);
  return MANY_POINTS.map((points, index) => {
    const id = `station-${index}`;
    return {
      id,
      label: `Station ${String(index + 1).padStart(2, '0')}`,
      points,
      color: colors[index % colors.length] ?? colors[0],
      mark: MANY_MARKS[index % MANY_MARKS.length] ?? 'circle',
      dash: MANY_DASHES[index % MANY_DASHES.length] ?? 'solid',
      emphasis: id === pickedLine ? 'strong' : index % 4 === 0 ? 'normal' : 'faint',
    };
  });
}

function lineColors(ctx: KitRenderContext): readonly [Color, ...Color[]] {
  return seriesColors(resolveRenderEnvironment(ctx).tokens);
}

function seriesColors({ colors }: KitTokens): readonly [Color, ...Color[]] {
  return [
    colors.series1,
    colors.series2,
    colors.series3,
    colors.series4,
    colors.info,
    colors.series6,
  ];
}

function clock(hour: number): string {
  return `${String(hour % DAY_HOURS).padStart(2, '0')}:00`;
}

/** A small repeatable unrest, so that demo lines do not look drawn with a ruler. */
function wave(x: number, seed: number): number {
  return x === 0 ? 0 : 1.5 * Math.sin(x / 5 + seed) + Math.sin(x / 2.3 + 2 * seed);
}
