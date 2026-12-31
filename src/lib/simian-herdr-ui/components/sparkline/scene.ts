/**
 * Kitchen-sink catalogue scenes for the headless `sparkline` component.
 *
 * All sample arrays are precomputed as module-level constants so rendering
 * never allocates fresh sample arrays per frame.
 */

import { h_flex, v_flex } from 'gpui-base';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSparkline } from './sparkline.ts';

const CPU_LOAD_SAMPLES: readonly number[] = [42, 46, 44, 51, 55, 53, 59, 64, 62, 68, 71, 74];
const LATENCY_MS_SAMPLES: readonly number[] = [38, 36, 35, 33, 34, 31, 29, 28, 27, 25, 24, 22];
const THROUGHPUT_MB_SAMPLES: readonly number[] = [
  120, 124, 118, 122, 126, 119, 121, 125, 117, 123, 122, 120,
];
const QUEUE_DEPTH_SAMPLES: readonly number[] = [4, 6, 5, 8, 11, 9, 14, 13, 16, 18, 17, 21];

const EXTREMES_VOLATILE_SAMPLES: readonly number[] = [
  54, 48, 32, 21, 45, 68, 89, 77, 63, 71, 58, 66,
];
const FLAT_BASELINE_SAMPLES: readonly number[] = [50, 50, 50, 50, 50, 50, 50, 50];
const ZERO_READING_SAMPLES: readonly number[] = [0, 0, 0, 0, 0, 0, 0, 0];

const EMPTY_SAMPLES: readonly number[] = [];
const DENSITY_COMPARE_SAMPLES: readonly number[] = [18, 22, 20, 27, 25, 31, 29, 36, 34, 40];

export const SPARKLINE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'sparkline',
  title: 'Sparkline',
  category: 'canvas-and-charts',
  summary:
    'Compact inline vector trendline with optional area fill, min/max/end extreme overlays, monospace value and unit readout, and non-color trend glyphs.',
  parts: ['root', 'label', 'plotFrame', 'readoutGroup', 'trendGlyph', 'value', 'unit', 'empty'],
  scenes: [
    {
      id: 'sparkline-telemetry-strip',
      title: 'Inline telemetry strip',
      description:
        'Compares four series with rising, falling, and flat trend glyphs, aligned monospace units, and subtle translucent area fills.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-sparkline-telemetry-list')
          .gap(tokens.space.s6)
          .children([
            renderSparkline(ctx, {
              id: 'scene-sparkline-cpu',
              label: 'CPU load',
              values: CPU_LOAD_SAMPLES,
              unit: '%',
              seriesIndex: 0,
              showArea: true,
            }),
            renderSparkline(ctx, {
              id: 'scene-sparkline-latency',
              label: 'p95 latency',
              values: LATENCY_MS_SAMPLES,
              unit: 'ms',
              seriesIndex: 1,
              showArea: true,
            }),
            renderSparkline(ctx, {
              id: 'scene-sparkline-throughput',
              label: 'Throughput',
              values: THROUGHPUT_MB_SAMPLES,
              unit: 'MB/s',
              seriesIndex: 2,
              showArea: true,
            }),
            renderSparkline(ctx, {
              id: 'scene-sparkline-queue',
              label: 'Queue depth',
              values: QUEUE_DEPTH_SAMPLES,
              unit: 'jobs',
              seriesIndex: 3,
              showArea: true,
            }),
          ]);
      },
    },
    {
      id: 'sparkline-extremes-and-baselines',
      title: 'Extremes, flat baseline, and zero reading',
      description:
        'Highlights min, max, and latest sample markers alongside a constant non-zero baseline and an explicit zero-value reading.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-sparkline-extremes-list')
          .gap(tokens.space.s6)
          .children([
            renderSparkline(ctx, {
              id: 'scene-sparkline-extremes',
              label: 'Dispatch jitter',
              values: EXTREMES_VOLATILE_SAMPLES,
              unit: 'ms',
              seriesIndex: 0,
              showArea: true,
              showExtremes: true,
            }),
            renderSparkline(ctx, {
              id: 'scene-sparkline-flat',
              label: 'Bus voltage',
              values: FLAT_BASELINE_SAMPLES,
              unit: 'V',
              seriesIndex: 4,
              showExtremes: true,
            }),
            renderSparkline(ctx, {
              id: 'scene-sparkline-zero',
              label: 'Dropped frames',
              values: ZERO_READING_SAMPLES,
              unit: 'err',
              seriesIndex: 5,
              showExtremes: true,
            }),
          ]);
      },
    },
    {
      id: 'sparkline-empty-and-densities',
      title: 'Empty stream and density comparison',
      description:
        'Pairs the empty fallback state with regular and compact density sparklines side by side.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-sparkline-density-row')
          .gap(tokens.space.s12)
          .items_start()
          .flex_wrap()
          .children([
            renderSparkline(ctx, {
              id: 'scene-sparkline-empty',
              label: 'Standby probe',
              values: EMPTY_SAMPLES,
              emptyLabel: 'No samples',
            }),
            renderSparkline(ctx, {
              id: 'scene-sparkline-regular',
              label: 'Regular density',
              values: DENSITY_COMPARE_SAMPLES,
              unit: 'req/s',
              seriesIndex: 0,
              density: 'regular',
              showArea: true,
              showExtremes: true,
            }),
            renderSparkline(ctx, {
              id: 'scene-sparkline-compact',
              label: 'Compact density',
              values: DENSITY_COMPARE_SAMPLES,
              unit: 'req/s',
              seriesIndex: 1,
              density: 'compact',
              showArea: true,
              showExtremes: true,
            }),
          ]);
      },
    },
  ],
};
