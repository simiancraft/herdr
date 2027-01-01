/**
 * Kitchen-sink catalogue scenes for the multi-series `line-chart` component.
 */

import { h_flex } from 'gpui-base';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { CartesianSeriesInput } from '../../behaviors/category-geometry.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderLineChart } from './line-chart.ts';

const THROUGHPUT_CATEGORIES: readonly string[] = [
  '00:00',
  '02:00',
  '04:00',
  '06:00',
  '08:00',
  '10:00',
  '12:00',
  '14:00',
  '16:00',
  '18:00',
];

const THROUGHPUT_SERIES: readonly CartesianSeriesInput[] = [
  {
    id: 'ingress',
    label: 'Ingress bus',
    values: [142, 168, 154, 196, 224, 248, 232, 260, 244, 272],
  },
  {
    id: 'egress',
    label: 'Egress bus',
    values: [98, 112, 126, 138, 162, 184, 176, 192, 204, 218],
  },
  {
    id: 'cache',
    label: 'Cache replay',
    values: [44, 52, 68, 60, 74, 86, 92, 84, 96, 108],
  },
];

const GAP_CATEGORIES: readonly string[] = [
  'T-08',
  'T-07',
  'T-06',
  'T-05',
  'T-04',
  'T-03',
  'T-02',
  'T-01',
  'Now',
];

const GAP_SERIES: readonly CartesianSeriesInput[] = [
  {
    id: 'primary',
    label: 'Primary probe',
    values: [64, 68, 72, null, null, 70, 74, 78, 81],
  },
  {
    id: 'backup',
    label: 'Backup probe',
    values: [58, 61, 63, 66, null, 65, 67, 71, 74],
  },
];

const EMPTY_CATEGORIES: readonly string[] = [];
const EMPTY_SERIES: readonly CartesianSeriesInput[] = [];

const COMPACT_CATEGORIES: readonly string[] = ['00m', '10m', '20m', '30m', '40m', '50m'];
const COMPACT_SERIES: readonly CartesianSeriesInput[] = [
  { id: 'cpu', label: 'Compute', values: [34, 48, 62, 55, 71, 64] },
  { id: 'mem', label: 'Memory', values: [42, 46, 51, 54, 58, 60] },
];

export const LINE_CHART_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'line-chart',
  title: 'Line Chart',
  category: 'canvas-and-charts',
  summary:
    'Multi-series cartesian line chart rendered in a single GPUI vector surface with monochrome-safe dash patterns and markers, unbridged null gaps, and shared datum tooltip inspection.',
  parts: ['root', 'plotFrame', 'legend', 'legendItem', 'tooltipSlot', 'empty'],
  scenes: [
    {
      id: 'line-chart-multi-series-throughput',
      title: 'Multi-series telemetry throughput',
      description:
        'Plots three telemetry channels with distinct stroke dash patterns, marker glyphs, legend keys, and an active datum tooltip open by default.',
      render: (ctx) =>
        renderLineChart(ctx, {
          id: 'scene-line-chart-throughput',
          title: 'Telemetry Throughput',
          subtitle: 'Three-channel rolling bandwidth',
          unit: 'MB/s',
          categories: THROUGHPUT_CATEGORIES,
          series: THROUGHPUT_SERIES,
          defaultActiveCategoryIndex: 5,
        }),
    },
    {
      id: 'line-chart-null-gaps',
      title: 'Interrupted sensor stream with null gaps',
      description:
        'Splits polyline segments cleanly across missing readings without bridging dropouts and reports unreported probes as - without a unit in the shared tooltip.',
      render: (ctx) =>
        renderLineChart(ctx, {
          id: 'scene-line-chart-gaps',
          title: 'Sensor Stream Continuity',
          subtitle: 'Unbridged probe dropouts across windows',
          unit: 'ms',
          categories: GAP_CATEGORIES,
          series: GAP_SERIES,
          defaultActiveCategoryIndex: 3,
        }),
    },
    {
      id: 'line-chart-empty-and-compact',
      title: 'Empty dataset state and compact density',
      description:
        'Compares the polite empty-state fallback against a compact density line chart for tight side-by-side instrumentation panels.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-line-chart-empty-compact-row')
          .gap(tokens.space.s12)
          .items_start()
          .flex_wrap()
          .children([
            renderLineChart(ctx, {
              id: 'scene-line-chart-empty',
              title: 'Pending Telemetry Feed',
              emptyLabel: 'No telemetry samples recorded',
              width: 280,
              height: 150,
              categories: EMPTY_CATEGORIES,
              series: EMPTY_SERIES,
            }),
            renderLineChart(ctx, {
              id: 'scene-line-chart-compact',
              density: 'compact',
              title: 'Compact Utilization',
              unit: '%',
              width: 300,
              height: 150,
              categories: COMPACT_CATEGORIES,
              series: COMPACT_SERIES,
              defaultActiveCategoryIndex: 2,
            }),
          ]);
      },
    },
  ],
};
