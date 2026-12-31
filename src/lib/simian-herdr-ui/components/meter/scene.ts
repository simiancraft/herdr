/**
 * Kitchen-sink catalogue scenes for `meter`, covering aligned inspector and
 * compact stacks, exact continuous percentages (0%, 1%, 63%, 100%), missing
 * ("Not reported") readings, five-segment ordinal ratings, threshold notches
 * with urgency marks, stale ("Last known") values, and standalone layout.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderMeter } from './meter.ts';

export const METER_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'meter',
  title: 'Meter',
  category: 'basics',
  summary:
    'Accessible scalar meter with compact, inspector, and standalone arrangements, continuous and five-segment ordinal scales, threshold notches, urgency and stale labels, and distinct zero vs missing states.',
  parts: [
    'root',
    'glyph',
    'label',
    'track',
    'fill',
    'segment',
    'threshold',
    'value',
    'status',
    'spinner',
    'missing',
  ],
  scenes: [
    {
      id: 'meter-inspector-stack',
      title: 'Aligned Inspector & Compact Stacks',
      description:
        'Four aligned inspector rows with stable series hues alongside a compact glyph-only stack.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const inspectorStack = v_flex()
          .id('scene-meter-inspector-col')
          .gap(tokens.space.s4)
          .p(tokens.space.s12)
          .bg(tokens.colors.plate)
          .children([
            renderMeter(ctx, {
              id: 'sink-meter-stack-1',
              variant: 'inspector',
              glyphText: '◆',
              label: 'Context Left',
              value: 63,
              unit: '%',
              series: 1,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-stack-2',
              variant: 'inspector',
              glyphText: '▲',
              label: 'Throughput',
              value: 84,
              unit: 'MB/s',
              series: 2,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-stack-3',
              variant: 'inspector',
              glyphText: '●',
              label: 'Queue Load',
              value: 42,
              unit: '%',
              series: 3,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-stack-4',
              variant: 'inspector',
              glyphText: '■',
              label: 'Cache Health',
              scale: 'segmented',
              min: 0,
              max: 5,
              value: 3,
              valueLabel: 'Medium',
              series: 4,
            }),
          ]);

        const compactStack = v_flex()
          .id('scene-meter-compact-col')
          .gap(tokens.space.s4)
          .p(tokens.space.s12)
          .bg(tokens.colors.plate)
          .children([
            renderMeter(ctx, {
              id: 'sink-meter-compact-1',
              variant: 'compact',
              glyphText: '◆',
              ariaLabel: 'Context remaining',
              value: 63,
              unit: '%',
              series: 1,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-compact-2',
              variant: 'compact',
              glyphText: '▲',
              ariaLabel: 'Memory pressure',
              value: 100,
              unit: '%',
              series: 2,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-compact-3',
              variant: 'compact',
              glyphText: '●',
              ariaLabel: 'Worker readiness',
              scale: 'segmented',
              min: 0,
              max: 5,
              value: 2,
              valueLabel: 'Low',
              series: 3,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-compact-4',
              variant: 'compact',
              glyphText: '■',
              ariaLabel: 'Sensor feed',
              value: null,
              series: 4,
            }),
          ]);

        return h_flex()
          .id('scene-meter-inspector-stack')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([inspectorStack, compactStack]);
      },
    },
    {
      id: 'meter-boundaries',
      title: 'Zero, Edges, Missing & Ordinal Scale',
      description:
        'Proof rows for 0%, 1%, 63%, 100%, missing ("Not reported"), and a five-segment ordinal level.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-meter-boundaries')
          .gap(tokens.space.s6)
          .p(tokens.space.s12)
          .bg(tokens.colors.plate)
          .children([
            renderMeter(ctx, {
              id: 'sink-meter-zero',
              label: 'Known Zero',
              value: 0,
              unit: '%',
              series: 1,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-one',
              label: 'One Percent',
              value: 1,
              unit: '%',
              series: 1,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-sixty-three',
              label: 'Exact Fraction',
              value: 63,
              unit: '%',
              series: 1,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-full',
              label: 'Full Scale',
              value: 100,
              unit: '%',
              series: 2,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-missing',
              label: 'Telemetry Feed',
              value: null,
              series: 5,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-ordinal',
              label: 'Signal Level',
              scale: 'segmented',
              segmentCount: 5,
              min: 0,
              max: 5,
              value: 4,
              valueLabel: 'High',
              series: 2,
            }),
          ]);
      },
    },
    {
      id: 'meter-states-standalone',
      title: 'Threshold, Urgency, Stale & Standalone',
      description:
        'Threshold notch with urgency mark, stale ("Last known") reading, pending/disabled states, and standalone full-width layout.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const standaloneWidth =
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32 +
          tokens.space.s32;

        return v_flex()
          .id('scene-meter-states-standalone')
          .gap(tokens.space.s10)
          .p(tokens.space.s12)
          .bg(tokens.colors.plate)
          .children([
            renderMeter(ctx, {
              id: 'sink-meter-threshold',
              label: 'Thermal Headroom',
              value: 88,
              unit: '%',
              threshold: 80,
              urgencyMark: '!',
              tone: 'danger',
              series: 6,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-stale',
              label: 'Remote Link',
              value: 54,
              unit: '%',
              staleLabel: 'Last known',
              series: 3,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-pending',
              label: 'Sampling',
              value: 37,
              unit: '%',
              pending: true,
              series: 5,
            }),
            renderMeter(ctx, {
              id: 'sink-meter-disabled',
              label: 'Archived Quota',
              value: 72,
              unit: '%',
              disabled: true,
              series: 1,
            }),
            div()
              .w(standaloneWidth)
              .child(
                renderMeter(ctx, {
                  id: 'sink-meter-standalone',
                  variant: 'standalone',
                  glyphText: '◆',
                  label: 'Context Remaining',
                  value: 63,
                  unit: '%',
                  threshold: 25,
                  minLabel: '0%',
                  maxLabel: '100%',
                  series: 1,
                }),
              ),
          ]);
      },
    },
  ],
};
