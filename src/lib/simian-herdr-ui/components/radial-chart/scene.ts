/**
 * Kitchen-sink catalogue scenes for the concentric `radial-chart` component.
 */

import { h_flex } from 'gpui-base';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { RadialRingInput } from '../../behaviors/round-geometry.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderRadialChart } from './radial-chart.ts';

const QUOTA_RINGS: readonly RadialRingInput[] = [
  { id: 'compute', label: 'Compute quota', value: 82, max: 100 },
  { id: 'memory', label: 'Memory pool', value: 68, max: 100 },
  { id: 'storage', label: 'Storage tier', value: 54, max: 100 },
  { id: 'network', label: 'Ingress budget', value: 39, max: 100 },
];

const THERMAL_GAUGE_RINGS: readonly RadialRingInput[] = [
  { id: 'package', label: 'Package power', value: 185, max: 250 },
  { id: 'thermal', label: 'Core thermal', value: 74, max: 100 },
  { id: 'vrm', label: 'VRM headroom', value: 62, max: 100 },
];

const EMPTY_RINGS: readonly RadialRingInput[] = [];

const COMPACT_RINGS: readonly RadialRingInput[] = [
  { id: 'cpu', label: 'CPU', value: 76, max: 100 },
  { id: 'gpu', label: 'GPU', value: 58, max: 100 },
  { id: 'io', label: 'I/O', value: 44, max: 100 },
];

export const RADIAL_CHART_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'radial-chart',
  title: 'Radial Chart',
  category: 'canvas-and-charts',
  summary:
    'Concentric radial progress rings and 270-degree open-bottom gauge dials rendered in a single GPUI vector surface with a centered summary readout, clickable ring legend rows, and shared tooltip inspection.',
  parts: ['root', 'plotFrame', 'legend', 'legendItem', 'tooltipSlot', 'empty'],
  scenes: [
    {
      id: 'radial-chart-concentric-quotas',
      title: 'Concentric 360-degree quota rings',
      description:
        'Plots four concentric subsystem quota rings with a centered summary readout, direct legend rows, and the shared chart tooltip open on the outermost ring.',
      render: (ctx) =>
        renderRadialChart(ctx, {
          id: 'scene-radial-chart-quotas',
          title: 'Cluster Quota Rings',
          subtitle: 'Concentric 360-degree utilization across subsystems',
          centerLabel: 'Quota Avg',
          unit: '%',
          rings: QUOTA_RINGS,
          defaultActiveRingIndex: 0,
        }),
    },
    {
      id: 'radial-chart-thermal-gauge',
      title: 'Open-bottom 270-degree thermal and power gauge',
      description:
        'Renders concentric open-bottom 270-degree telemetry arcs for power and thermal envelopes with keyboard and radial-distance pointer inspection.',
      render: (ctx) =>
        renderRadialChart(ctx, {
          id: 'scene-radial-chart-gauge',
          title: 'Thermal and Power Gauge',
          subtitle: 'Open-bottom 270-degree hardware envelope',
          centerLabel: 'Dial Avg',
          sweep: 'gauge',
          unit: 'W',
          rings: THERMAL_GAUGE_RINGS,
        }),
    },
    {
      id: 'radial-chart-empty-and-compact',
      title: 'Empty state and compact density',
      description:
        'Compares the polite empty-state fallback against a compact density radial dial for tight side-by-side instrumentation panels.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-radial-chart-empty-compact-row')
          .gap(tokens.space.s12)
          .items_start()
          .flex_wrap()
          .children([
            renderRadialChart(ctx, {
              id: 'scene-radial-chart-empty',
              title: 'Pending Ring Feed',
              emptyLabel: 'No radial metrics recorded',
              size: 160,
              rings: EMPTY_RINGS,
            }),
            renderRadialChart(ctx, {
              id: 'scene-radial-chart-compact',
              density: 'compact',
              title: 'Compact Utilization Dial',
              centerLabel: 'Avg',
              sweep: 'gauge',
              unit: '%',
              size: 152,
              ringThickness: 10,
              ringGap: 4,
              rings: COMPACT_RINGS,
            }),
          ]);
      },
    },
  ],
};
