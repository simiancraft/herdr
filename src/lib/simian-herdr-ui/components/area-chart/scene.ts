/**
 * Kitchen-sink catalogue scenes for the stacked and layered `area-chart` component.
 */

import { h_flex } from 'gpui-base';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { CartesianSeriesInput } from '../../behaviors/category-geometry.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderAreaChart } from './area-chart.ts';

const POWER_CATEGORIES: readonly string[] = [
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

const POWER_SERIES: readonly CartesianSeriesInput[] = [
  {
    id: 'compute',
    label: 'Compute racks',
    values: [110, 118, 124, 146, 172, 188, 180, 196, 184, 168],
  },
  {
    id: 'storage',
    label: 'Storage array',
    values: [54, 58, 60, 64, 72, 76, 74, 78, 75, 70],
  },
  {
    id: 'cooling',
    label: 'Cooling loop',
    values: [32, 34, 36, 42, 50, 56, 54, 58, 52, 46],
  },
];

const LAYERED_CATEGORIES: readonly string[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
  'Next',
];

const LAYERED_SERIES: readonly CartesianSeriesInput[] = [
  {
    id: 'east',
    label: 'East region',
    values: [148, 176, 164, 198, 212, 154, 142, 186],
  },
  {
    id: 'west',
    label: 'West region',
    values: [118, 140, 156, 168, 174, 132, 126, 158],
  },
  {
    id: 'central',
    label: 'Central region',
    values: [84, 96, 112, 108, 124, 98, 92, 116],
  },
];

const EMPTY_CATEGORIES: readonly string[] = [];
const EMPTY_SERIES: readonly CartesianSeriesInput[] = [];

const COMPACT_CATEGORIES: readonly string[] = ['00m', '10m', '20m', '30m', '40m', '50m'];
const COMPACT_SERIES: readonly CartesianSeriesInput[] = [
  { id: 'rx', label: 'Receive', values: [28, 36, 44, 40, 52, 48] },
  { id: 'tx', label: 'Transmit', values: [18, 22, 26, 30, 34, 29] },
];

export const AREA_CHART_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'area-chart',
  title: 'Area Chart',
  category: 'canvas-and-charts',
  summary:
    'Stacked and layered cartesian area chart rendered in a single GPUI vector surface with translucent polygons, monochrome-safe dashed top strokes and markers, and shared tooltip inspection with stacked totals.',
  parts: ['root', 'plotFrame', 'legend', 'tooltipSlot', 'empty'],
  scenes: [
    {
      id: 'area-chart-stacked-power-budget',
      title: 'Stacked cluster power budget',
      description:
        'Stacks three cluster subsystems into cumulative translucent bands and displays the combined draw as a Total subtitle in the open shared chart tooltip.',
      render: (ctx) =>
        renderAreaChart(ctx, {
          id: 'scene-area-chart-power',
          mode: 'stacked',
          title: 'Cluster Power Budget',
          subtitle: 'Cumulative subsystem draw across 2-hour windows',
          unit: 'kW',
          categories: POWER_CATEGORIES,
          series: POWER_SERIES,
          defaultActiveCategoryIndex: 5,
        }),
    },
    {
      id: 'area-chart-layered-comparison',
      title: 'Layered regional comparison',
      description:
        'Overlays three independent translucent area bands from a shared zero baseline with distinct top stroke dash patterns and vertex marker glyphs.',
      render: (ctx) =>
        renderAreaChart(ctx, {
          id: 'scene-area-chart-layered',
          mode: 'layered',
          title: 'Regional Request Volume',
          subtitle: 'Overlapping translucent envelopes with distinct top strokes',
          unit: 'req/s',
          categories: LAYERED_CATEGORIES,
          series: LAYERED_SERIES,
        }),
    },
    {
      id: 'area-chart-empty-and-compact',
      title: 'Empty dataset state and compact density',
      description:
        'Compares the polite empty-state placeholder against a compact density stacked area chart for tight side-by-side instrumentation panels.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-area-chart-empty-compact-row')
          .gap(tokens.space.s12)
          .items_start()
          .flex_wrap()
          .children([
            renderAreaChart(ctx, {
              id: 'scene-area-chart-empty',
              title: 'Pending Power Feed',
              emptyLabel: 'No power samples recorded',
              width: 280,
              height: 150,
              categories: EMPTY_CATEGORIES,
              series: EMPTY_SERIES,
            }),
            renderAreaChart(ctx, {
              id: 'scene-area-chart-compact',
              density: 'compact',
              mode: 'stacked',
              title: 'Compact Link Load',
              unit: 'Mb/s',
              width: 300,
              height: 150,
              categories: COMPACT_CATEGORIES,
              series: COMPACT_SERIES,
            }),
          ]);
      },
    },
  ],
};
