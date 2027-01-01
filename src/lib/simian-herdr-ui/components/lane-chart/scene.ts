/**
 * Kitchen-sink catalogue scenes for the `lane-chart` component.
 */

import { type Color, div, type NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../adapter/render-part.ts';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { LaneMoment, LaneStretch, LaneStretchTone } from '../../behaviors/lane-geometry.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import {
  type LaneChartAxis,
  type LaneChartLane,
  type LaneChartLegendItem,
  renderLaneChart,
  renderLaneChartLegend,
} from './lane-chart.ts';

const HOUR_MS = 3_600_000;
const NIGHT_START_MS = new Date(2030, 0, 14, 21).getTime();
const SCENE_WIDTH = 640;
const NARROW_WIDTH = 340;

const NIGHT: LaneChartAxis = {
  fromMs: NIGHT_START_MS,
  toMs: NIGHT_START_MS + 10 * HOUR_MS,
  ticks: [1, 3, 5, 7, 9].map((hour) => ({
    atMs: NIGHT_START_MS + hour * HOUR_MS,
    label: `${String((21 + hour) % 24).padStart(2, '0')}:00`,
  })),
  midnights: [NIGHT_START_MS + 3 * HOUR_MS],
  lastVisitMs: NIGHT_START_MS + 1.5 * HOUR_MS,
};

const TONE_LABELS: Readonly<Record<LaneStretchTone, string>> = {
  solid: 'Running',
  thin: 'Standing by',
  alert: 'Asks for a hand',
  hatched: 'No record',
  absent: 'Not there',
};

type StretchRow = readonly [fromHour: number, toHour: number, tone: LaneStretchTone];

const LANES: readonly LaneChartLane[] = [
  {
    id: 'press',
    label: 'Printing press',
    attention: true,
    stretches: stretchesOf([
      [0, 0.8, 'thin'],
      [0.8, 4.2, 'solid'],
      [4.2, 4.6, 'alert'],
      [4.6, 9.4, 'solid'],
      [9.4, 10, 'alert'],
    ]),
    moments: momentsOf('press', [1.2, 2.1, 2.2, 3.9, 6.5, 8.8]),
  },
  {
    id: 'folder',
    label: 'Folding table',
    stretches: stretchesOf([
      [0, 2.5, 'absent'],
      [2.5, 3.5, 'thin'],
      [3.5, 5, 'hatched'],
      [5, 8.6, 'solid'],
      [8.6, 10, 'thin'],
    ]),
    moments: momentsOf('folder', [5.6, 7.3, 8.5]),
  },
  {
    id: 'dispatch',
    label: 'Dispatch',
    stretches: stretchesOf([
      [0, 6, 'thin'],
      [6, 7, 'solid'],
      [7, 10, 'thin'],
    ]),
    moments: [
      ...momentsOf('dispatch', [6.4]).map((moment): LaneMoment => ({ ...moment, shape: 'ring' })),
      ...momentsOf('dispatch', [6.9, 9.1]).map(
        (moment): LaneMoment => ({ ...moment, shape: 'diamond', label: 'Van left' }),
      ),
    ],
  },
];

const LEGEND: readonly LaneChartLegendItem[] = [
  { id: 'solid', swatch: { kind: 'stretch', tone: 'solid' }, label: TONE_LABELS.solid },
  { id: 'thin', swatch: { kind: 'stretch', tone: 'thin' }, label: TONE_LABELS.thin },
  { id: 'alert', swatch: { kind: 'stretch', tone: 'alert' }, label: TONE_LABELS.alert },
  { id: 'hatched', swatch: { kind: 'stretch', tone: 'hatched' }, label: TONE_LABELS.hatched },
  { id: 'absent', swatch: { kind: 'stretch', tone: 'absent' }, label: TONE_LABELS.absent },
  { id: 'dot', swatch: { kind: 'moment', shape: 'dot' }, label: 'Batch done' },
  { id: 'ring', swatch: { kind: 'moment', shape: 'ring' }, label: 'Batch done, noted later' },
  { id: 'diamond', swatch: { kind: 'moment', shape: 'diamond' }, label: 'Van left' },
  { id: 'last-visit', swatch: { kind: 'last-visit' }, label: 'Last visit' },
];

export const LANE_CHART_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'lane-chart',
  title: 'Lane Chart',
  category: 'canvas-and-charts',
  summary:
    'One stretch of time shared by many lanes: each lane has a head, stretches in five tones, moments that merge into counted marks, and a tail, read by pointer or arrow keys.',
  parts: [
    'root',
    'axis',
    'axisHead',
    'tick',
    'lane',
    'head',
    'track',
    'tail',
    'cursor',
    'readout',
    'legend',
    'legendItem',
  ],
  scenes: [
    {
      id: 'lane-chart-night',
      title: 'A night in three lanes',
      description:
        'Lanes with every stretch tone, counted marks, midnight, the last visit, and a legend. Arrow keys read a lane; Up and Down keep the time.',
      render: (ctx) =>
        div()
          .flex()
          .flex_col()
          .w(SCENE_WIDTH)
          .children([
            renderLaneChart(ctx, {
              id: 'scene-lane-chart-night',
              axis: NIGHT,
              width: SCENE_WIDTH,
              lanes: LANES.map((lane) => ({ ...lane, ...laneZones(ctx, lane) })),
            }),
            renderLaneChartLegend(ctx, {
              id: 'scene-lane-chart-night-legend',
              items: LEGEND,
              columnWidth: SCENE_WIDTH / 4,
            }),
          ]),
    },
    {
      id: 'lane-chart-highlighted',
      title: 'Highlighted moments, tail under the head',
      description:
        'A narrow chart that brings out two moments and fades the rest; the tail moves under the head.',
      render: (ctx) =>
        renderLaneChart(ctx, {
          id: 'scene-lane-chart-highlighted',
          axis: NIGHT,
          width: NARROW_WIDTH,
          headWidth: 110,
          tailWidth: 0,
          highlighted: HIGHLIGHTED,
          lanes: LANES.map((lane) => ({ ...lane, ...laneZones(ctx, lane) })),
        }),
    },
    {
      id: 'lane-chart-head-above',
      title: 'Names over the tracks',
      description:
        'In the same narrow width each name and its tail stand on a line over a track as wide as the chart.',
      render: (ctx) =>
        renderLaneChart(ctx, {
          id: 'scene-lane-chart-head-above',
          axis: NIGHT,
          width: NARROW_WIDTH,
          headHeight: 24,
          laneHeight: 72,
          lanes: LANES.map((lane) => ({ ...lane, ...laneZones(ctx, lane) })),
        }),
    },
  ],
};

const HIGHLIGHTED: ReadonlySet<string> = new Set(['dispatch-6.9', 'dispatch-9.1']);

function stretchesOf(rows: readonly StretchRow[]): readonly LaneStretch[] {
  return rows.map(([fromHour, toHour, tone]) => ({
    id: `${tone}-${fromHour}`,
    tone,
    label: TONE_LABELS[tone],
    fromMs: NIGHT_START_MS + fromHour * HOUR_MS,
    toMs: NIGHT_START_MS + toHour * HOUR_MS,
  }));
}

function momentsOf(laneId: string, hours: readonly number[]): readonly LaneMoment[] {
  return hours.map((hour) => ({
    id: `${laneId}-${hour}`,
    shape: 'dot',
    atMs: NIGHT_START_MS + hour * HOUR_MS,
    label: 'Batch done',
  }));
}

function laneZones(
  ctx: KitRenderContext,
  lane: LaneChartLane,
): { readonly headZone: NativeElement; readonly tailZone: NativeElement } {
  const { tokens } = resolveRenderEnvironment(ctx);
  const line = (text: string, color: Color) =>
    div()
      .text_size(tokens.fontSize.sm)
      .line_height(`${tokens.lineHeight.sm}px`)
      .text_color(color)
      .truncate()
      .child(text);
  return {
    headZone: line(lane.label, tokens.colors.foreground),
    tailZone: line(`${lane.moments.length} moments`, tokens.colors.soft),
  };
}
