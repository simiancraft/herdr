/**
 * Kitchen-sink catalogue scenes for the part-to-whole `pie-chart` component.
 */

import { h_flex } from 'gpui-base';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { PieDatumInput } from '../../behaviors/chart-geometry.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderPieChart } from './pie-chart.ts';

const STORAGE_ALLOCATION_SLICES: readonly PieDatumInput[] = [
  { id: 'snapshots', label: 'Snapshots', value: 425 },
  { id: 'datasets', label: 'Datasets', value: 260 },
  { id: 'indexes', label: 'Indexes', value: 185 },
  { id: 'logs', label: 'Audit logs', value: 90 },
  { id: 'cache', label: 'Scratch cache', value: 40 },
];

const WORKLOAD_CLASS_SLICES: readonly PieDatumInput[] = [
  { id: 'compute', label: 'Batch compute', value: 48 },
  { id: 'inference', label: 'Model serving', value: 29 },
  { id: 'ingest', label: 'Stream ingest', value: 15 },
  { id: 'maintenance', label: 'Maintenance', value: 8 },
];

const ZERO_TOTAL_SLICES: readonly PieDatumInput[] = [{ id: 'idle', label: 'Idle pool', value: 0 }];

const COMPACT_QUEUE_SLICES: readonly PieDatumInput[] = [
  { id: 'active', label: 'Active', value: 64 },
  { id: 'queued', label: 'Queued', value: 24 },
  { id: 'reserved', label: 'Reserved', value: 12 },
];

export const PIE_CHART_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'pie-chart',
  title: 'Pie Chart',
  category: 'canvas-and-charts',
  summary:
    'Part-to-whole donut and solid pie chart rendered in a single GPUI vector surface with centered donut totals, slice marker glyphs, clickable percentage legend rows, and shared tooltip inspection.',
  parts: ['root', 'plotFrame', 'legend', 'legendItem', 'tooltipSlot', 'empty'],
  scenes: [
    {
      id: 'pie-chart-donut-storage',
      title: 'Donut storage allocation with center total',
      description:
        'Displays cluster storage shares in donut mode with a centered monospace total, clickable percentage legend rows, and an active shared chart-tooltip open by default.',
      render: (ctx) =>
        renderPieChart(ctx, {
          id: 'scene-pie-chart-storage',
          variant: 'donut',
          title: 'Storage Allocation',
          subtitle: 'Cluster volume breakdown across five tiers',
          centerLabel: 'Allocated',
          unit: 'GB',
          slices: STORAGE_ALLOCATION_SLICES,
          defaultActiveSliceIndex: 0,
        }),
    },
    {
      id: 'pie-chart-solid-workloads',
      title: 'Solid pie chart across four workload classes',
      description:
        'Compares four compute queue classes in solid pie mode with non-color slice markers and interactive slice highlighting.',
      render: (ctx) =>
        renderPieChart(ctx, {
          id: 'scene-pie-chart-workloads',
          variant: 'pie',
          title: 'Workload Classes',
          subtitle: 'Core share across four scheduling queues',
          unit: 'cores',
          slices: WORKLOAD_CLASS_SLICES,
        }),
    },
    {
      id: 'pie-chart-empty-and-compact',
      title: 'Zero dataset fallback and compact density',
      description:
        'Compares the polite zero-total empty fallback against a compact density donut chart suited for narrow telemetry panels.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-pie-chart-empty-compact-row')
          .gap(tokens.space.s12)
          .items_start()
          .flex_wrap()
          .children([
            renderPieChart(ctx, {
              id: 'scene-pie-chart-empty',
              title: 'Unallocated Pool',
              emptyLabel: 'No allocation data recorded',
              size: 148,
              slices: ZERO_TOTAL_SLICES,
            }),
            renderPieChart(ctx, {
              id: 'scene-pie-chart-compact',
              density: 'compact',
              variant: 'donut',
              title: 'Compact Queue Share',
              centerLabel: 'Slots',
              size: 148,
              slices: COMPACT_QUEUE_SLICES,
            }),
          ]);
      },
    },
  ],
};
