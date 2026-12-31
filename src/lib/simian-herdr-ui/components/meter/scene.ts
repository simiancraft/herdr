/**
 * Kitchen-sink catalogue scenes for `meter`, covering aligned inspector and
 * compact stacks, exact continuous percentages (0%, 1%, 63%, 100%), missing
 * ("Not reported") readings, five-segment ordinal ratings, threshold notches
 * with urgency marks, stale ("Last known") values, standalone layout, and a
 * mark for the usual value.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderMeter } from './meter.ts';

const SHIFTS = [
  { label: 'Night', value: 3, usual: 2 },
  { label: 'Day', value: 14, usual: 10 },
  { label: 'Evening', value: 9, usual: 6 },
  { label: 'Holiday', value: 0, usual: 4 },
];

export const METER_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'meter',
  title: 'Meter',
  category: 'basics',
  summary: 'Read a value against its scale.',
  parts: [
    'root',
    'glyph',
    'label',
    'track',
    'fill',
    'segment',
    'threshold',
    'reference',
    'value',
    'status',
    'spinner',
    'missing',
  ],
  scenes: [
    {
      id: 'meter-inspector-stack',
      title: 'Inspector and compact rows',
      description: 'Follow each glyph across both groups.',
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
      title: 'Scale and availability',
      description: 'Compare a measured zero with a missing reading.',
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
      title: 'Thresholds and freshness',
      description: 'A notch marks the limit. Last known flags an older reading.',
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
    {
      id: 'meter-reference',
      title: 'Compared with the usual value',
      description: 'The mark across each bar is the usual value; hover a row to read it.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-meter-reference-col')
          .gap(tokens.space.s4)
          .children(
            SHIFTS.map(({ label, value, usual }, index) =>
              renderMeter(ctx, {
                id: `sink-meter-reference-${index}`,
                label,
                value,
                max: 16,
                reference: { value: usual, label: 'Usually' },
                series: 1,
              }),
            ),
          );
      },
    },
  ],
};
