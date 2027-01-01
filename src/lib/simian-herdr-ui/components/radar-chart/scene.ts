/**
 * Kitchen-sink catalogue scenes for the multivariate polar `radar-chart` component.
 */

import { h_flex } from 'gpui-base';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { RadarSeriesInput } from '../../behaviors/round-geometry.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderRadarChart } from './radar-chart.ts';

const FLEET_CAPABILITY_AXES: readonly string[] = [
  'Range',
  'Payload',
  'Endurance',
  'Telemetry',
  'Resilience',
  'Efficiency',
];

const FLEET_CAPABILITY_SERIES: readonly RadarSeriesInput[] = [
  {
    id: 'baseline',
    label: 'Baseline config',
    values: [82, 74, 68, 86, 78, 70],
  },
  {
    id: 'expedition',
    label: 'Long-range config',
    values: [94, 62, 90, 76, 84, 88],
  },
];

const SUBSYSTEM_HEALTH_AXES: readonly string[] = [
  'Compute',
  'Storage',
  'Network',
  'Thermal',
  'Power',
];

const SUBSYSTEM_HEALTH_SERIES: readonly RadarSeriesInput[] = [
  {
    id: 'nominal',
    label: 'Nominal profile',
    values: [88, 92, 85, 80, 90],
  },
  {
    id: 'peak',
    label: 'Peak load profile',
    values: [96, 78, 91, 62, 74],
  },
  {
    id: 'reserve',
    label: 'Reserve profile',
    values: [54, 70, 66, 94, 96],
  },
];

const INSUFFICIENT_AXES: readonly string[] = ['Compute', 'Memory'];
const INSUFFICIENT_SERIES: readonly RadarSeriesInput[] = [
  { id: 'probe', label: 'Probe', values: [64, 72] },
];

const COMPACT_AXES: readonly string[] = ['CPU', 'Mem', 'Disk', 'Net', 'Bus'];
const COMPACT_SERIES: readonly RadarSeriesInput[] = [
  { id: 'primary', label: 'Primary', values: [72, 68, 84, 79, 64] },
  { id: 'standby', label: 'Standby', values: [58, 74, 70, 66, 82] },
];

export const RADAR_CHART_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'radar-chart',
  title: 'Radar Chart',
  category: 'canvas-and-charts',
  summary:
    'Multivariate polar web chart rendered in a single GPUI vector surface with concentric rings, active spoke highlighting, dashed series polygons, vertex markers, and shared spoke tooltip inspection.',
  parts: ['root', 'plotFrame', 'legend', 'legendItem', 'tooltipSlot', 'empty'],
  scenes: [
    {
      id: 'radar-chart-fleet-capability',
      title: 'Six-axis fleet capability profile',
      description:
        'Compares two fleet configurations across six operational axes with distinct polygon dash patterns, vertex glyphs, and an active shared chart-tooltip open by default.',
      render: (ctx) =>
        renderRadarChart(ctx, {
          id: 'scene-radar-chart-fleet',
          title: 'Fleet Capability Profile',
          subtitle: 'Six-axis configuration comparison',
          unit: 'pts',
          maxValue: 100,
          axes: FLEET_CAPABILITY_AXES,
          series: FLEET_CAPABILITY_SERIES,
          defaultActiveAxisIndex: 0,
        }),
    },
    {
      id: 'radar-chart-subsystem-health',
      title: 'Five-axis subsystem health benchmark',
      description:
        'Overlays three subsystem operating profiles across five radial metrics with non-color stroke dash patterns and vertex markers.',
      render: (ctx) =>
        renderRadarChart(ctx, {
          id: 'scene-radar-chart-health',
          title: 'Subsystem Health Benchmark',
          subtitle: 'Nominal, peak load, and reserve telemetry',
          unit: '%',
          maxValue: 100,
          axes: SUBSYSTEM_HEALTH_AXES,
          series: SUBSYSTEM_HEALTH_SERIES,
        }),
    },
    {
      id: 'radar-chart-empty-and-compact',
      title: 'Insufficient axes state and compact density',
      description:
        'Compares the polite insufficient-axes fallback against a compact density radar chart sized for side-by-side instrumentation panels.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-radar-chart-empty-compact-row')
          .gap(tokens.space.s12)
          .items_start()
          .flex_wrap()
          .children([
            renderRadarChart(ctx, {
              id: 'scene-radar-chart-empty',
              title: 'Pending Polar Metrics',
              size: 196,
              axes: INSUFFICIENT_AXES,
              series: INSUFFICIENT_SERIES,
            }),
            renderRadarChart(ctx, {
              id: 'scene-radar-chart-compact',
              density: 'compact',
              title: 'Compact Node Profile',
              unit: '%',
              maxValue: 100,
              size: 196,
              axes: COMPACT_AXES,
              series: COMPACT_SERIES,
            }),
          ]);
      },
    },
  ],
};
