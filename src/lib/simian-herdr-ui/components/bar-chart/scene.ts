/**
 * Kitchen-sink catalogue scenes for the grouped and stacked `bar-chart` component.
 */

import { h_flex } from 'gpui-base';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { CartesianSeriesInput } from '../../behaviors/category-geometry.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderBarChart } from './bar-chart.ts';

const DISPATCH_CATEGORIES: readonly string[] = [
  'North',
  'East',
  'South',
  'West',
  'Central',
  'Coastal',
];

const DISPATCH_SERIES: readonly CartesianSeriesInput[] = [
  {
    id: 'freight',
    label: 'Freight',
    values: [148, 176, 162, 194, 138, 168],
  },
  {
    id: 'express',
    label: 'Express',
    values: [96, 118, 134, 112, 104, 126],
  },
  {
    id: 'cold',
    label: 'Cold chain',
    values: [54, 62, 71, 68, 49, 64],
  },
];

const ALLOCATION_CATEGORIES: readonly string[] = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'];

const ALLOCATION_SERIES: readonly CartesianSeriesInput[] = [
  {
    id: 'compute',
    label: 'Compute',
    values: [42, 48, 56, 61, 64],
  },
  {
    id: 'storage',
    label: 'Storage',
    values: [28, 34, 38, 44, 46],
  },
  {
    id: 'network',
    label: 'Network',
    values: [16, 19, 22, 24, 28],
  },
];

const RANK_CATEGORIES: readonly string[] = ['Gateway', 'Planner', 'Indexer', 'Ledger', 'Archive'];

const RANK_SERIES: readonly CartesianSeriesInput[] = [
  {
    id: 'latency',
    label: 'P95 response',
    values: [184, 146, 112, 88, 64],
  },
];

const EMPTY_CATEGORIES: readonly string[] = [];
const EMPTY_SERIES: readonly CartesianSeriesInput[] = [];

const COMPACT_CATEGORIES: readonly string[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const COMPACT_SERIES: readonly CartesianSeriesInput[] = [
  { id: 'build', label: 'Build', values: [24, 32, 28, 36, 30] },
  { id: 'verify', label: 'Verify', values: [18, 22, 20, 26, 24] },
];

export const BAR_CHART_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'bar-chart',
  title: 'Bar Chart',
  category: 'canvas-and-charts',
  summary:
    'Grouped and stacked categorical bar chart rendered in a single GPUI vector surface across vertical and horizontal orientations with direct value labels, non-color legend keys, and shared tooltip inspection.',
  parts: ['root', 'plotFrame', 'legend', 'legendItem', 'tooltipSlot', 'empty'],
  scenes: [
    {
      id: 'bar-chart-grouped-dispatch',
      title: 'Grouped regional dispatch comparison',
      description:
        'Compares three regional dispatch lanes side by side in vertical orientation with marker-keyed legend entries and an active category tooltip open by default.',
      render: (ctx) =>
        renderBarChart(ctx, {
          id: 'scene-bar-chart-dispatch',
          title: 'Regional Dispatch Volume',
          subtitle: 'Three-lane weekly load distribution',
          unit: 'jobs',
          mode: 'grouped',
          orientation: 'vertical',
          categories: DISPATCH_CATEGORIES,
          series: DISPATCH_SERIES,
          defaultActiveCategoryIndex: 2,
        }),
    },
    {
      id: 'bar-chart-stacked-and-horizontal',
      title: 'Stacked resource allocation and horizontal rank bars',
      description:
        'Pairs a stacked vertical allocation breakdown with a horizontal latency ranking chart, both displaying direct numeric value labels.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-bar-chart-stacked-horizontal-row')
          .gap(tokens.space.s12)
          .items_start()
          .flex_wrap()
          .children([
            renderBarChart(ctx, {
              id: 'scene-bar-chart-stacked',
              title: 'Resource Allocation',
              subtitle: 'Cumulative capacity by quarter',
              unit: 'TB',
              mode: 'stacked',
              orientation: 'vertical',
              width: 340,
              height: 200,
              showValues: true,
              categories: ALLOCATION_CATEGORIES,
              series: ALLOCATION_SERIES,
            }),
            renderBarChart(ctx, {
              id: 'scene-bar-chart-horizontal',
              title: 'Service Latency Rank',
              subtitle: 'Horizontal direct-labeled comparison',
              unit: 'ms',
              mode: 'grouped',
              orientation: 'horizontal',
              width: 340,
              height: 200,
              showValues: true,
              showLegend: false,
              categories: RANK_CATEGORIES,
              series: RANK_SERIES,
            }),
          ]);
      },
    },
    {
      id: 'bar-chart-empty-and-compact',
      title: 'Empty dataset state and compact density',
      description:
        'Compares the polite empty-state placeholder against a compact density stacked bar chart for dense telemetry strips.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-bar-chart-empty-compact-row')
          .gap(tokens.space.s12)
          .items_start()
          .flex_wrap()
          .children([
            renderBarChart(ctx, {
              id: 'scene-bar-chart-empty',
              title: 'Pending Dispatch Feed',
              emptyLabel: 'No dispatch metrics recorded',
              width: 280,
              height: 150,
              categories: EMPTY_CATEGORIES,
              series: EMPTY_SERIES,
            }),
            renderBarChart(ctx, {
              id: 'scene-bar-chart-compact',
              density: 'compact',
              title: 'Compact Pipeline Jobs',
              unit: 'runs',
              mode: 'stacked',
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
