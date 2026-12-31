/**
 * Kitchen-sink catalogue scenes for the shared `chart-tooltip` component.
 */

import { h_flex } from 'gpui-base';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderChartTooltip } from './chart-tooltip.ts';

export const CHART_TOOLTIP_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'chart-tooltip',
  title: 'Chart Tooltip',
  category: 'canvas-and-charts',
  summary:
    'Shared chart datum readout presenting a category heading, grayscale-distinct series markers and swatches, and right-aligned monospace values and units.',
  parts: [
    'root',
    'header',
    'heading',
    'title',
    'note',
    'subtitle',
    'list',
    'row',
    'rank',
    'marker',
    'swatch',
    'seriesLabel',
    'valueGroup',
    'value',
    'unit',
    'footer',
  ],
  scenes: [
    {
      id: 'chart-tooltip-multi-series',
      title: 'Multi-series datum readout',
      description:
        'Pairs a datum timestamp with four keyed series rows, combining distinct marker shapes, series palette swatches, and aligned monospace units.',
      render: (ctx) =>
        renderChartTooltip(ctx, {
          id: 'scene-chart-tooltip-multi',
          title: 'Window 04 · 14:00 UTC',
          subtitle: 'Combined load: 184.6 MW',
          rows: [
            { id: 'compute', label: 'Compute array', value: '96.4', unit: 'MW', seriesIndex: 0 },
            { id: 'coolant', label: 'Thermal loop', value: '42.0', unit: 'MW', seriesIndex: 1 },
            { id: 'relay', label: 'Relay uplink', value: '31.2', unit: 'MW', seriesIndex: 2 },
            { id: 'reserve', label: 'Auxiliary bus', value: '15.0', unit: 'MW', seriesIndex: 3 },
          ],
          footer: 'Sampled across 12 active nodes',
        }),
    },
    {
      id: 'chart-tooltip-highlight-and-missing',
      title: 'Highlighted series, zero, and missing readings',
      description:
        'Highlights the inspected series row while distinguishing an explicit zero reading (0 ms) from an unreported reading (- without unit).',
      render: (ctx) =>
        renderChartTooltip(ctx, {
          id: 'scene-chart-tooltip-missing',
          title: 'Relay Gate B · Dispatch Latency',
          rows: [
            {
              id: 'p95',
              label: 'p95 dispatch',
              value: 18,
              unit: 'ms',
              seriesIndex: 0,
              highlighted: true,
            },
            { id: 'drops', label: 'Dropped packets', value: 0, unit: 'pkts', seriesIndex: 1 },
            { id: 'remote', label: 'Standby probe', value: null, unit: 'ms', seriesIndex: 5 },
          ],
        }),
    },
    {
      id: 'chart-tooltip-densities',
      title: 'Regular vs compact density',
      description:
        'Compares regular and compact callout framing side by side for tight sparkline and multi-chart dashboards.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-chart-tooltip-densities-row')
          .gap(tokens.space.s12)
          .items_start()
          .flex_wrap()
          .children([
            renderChartTooltip(ctx, {
              id: 'scene-chart-tooltip-regular',
              density: 'regular',
              title: 'Regular · Sector 01',
              rows: [
                { id: 'in', label: 'Ingress', value: '412', unit: 'MB/s', seriesIndex: 0 },
                { id: 'out', label: 'Egress', value: '289', unit: 'MB/s', seriesIndex: 4 },
              ],
            }),
            renderChartTooltip(ctx, {
              id: 'scene-chart-tooltip-compact',
              density: 'compact',
              title: 'Compact · Sector 01',
              rows: [
                { id: 'in', label: 'Ingress', value: '412', unit: 'MB/s', seriesIndex: 0 },
                { id: 'out', label: 'Egress', value: '289', unit: 'MB/s', seriesIndex: 4 },
              ],
            }),
          ]);
      },
    },
  ],
};
