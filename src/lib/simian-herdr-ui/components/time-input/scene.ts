/**
 * Kitchen-sink catalogue scenes for `time-input`, covering 24-hour HH:MM and
 * HH:MM:SS with explicit units, 12-hour AM/PM mode, per-segment invalid
 * feedback (invalid hour vs invalid minute), disabled/read-only, and densities.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTimeInput } from './time-input.ts';

export const TIME_INPUT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'time-input',
  title: 'Time Input',
  category: 'text-entry',
  summary:
    'Segmented time editor with 24-hour and 12-hour AM/PM cycles, optional seconds, explicit unit badge, and per-segment invalid feedback.',
  parts: ['root', 'field', 'segment', 'literal', 'unit', 'error'],
  scenes: [
    {
      id: 'time-input-24h-and-12h',
      title: '24-Hour Explicit Units & 12-Hour AM/PM Mode',
      description:
        'Shows HH:MM and HH:MM:SS with explicit "24h UTC" units beside a 12-hour AM/PM input with interactive period toggle.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-time-input-cycles')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([
            renderTimeInput(ctx, {
              id: 'sink-time-24h',
              ariaLabel: 'Scheduled UTC time',
              defaultValue: '18:30',
              unitLabel: '24h UTC',
            }),
            renderTimeInput(ctx, {
              id: 'sink-time-24h-seconds',
              ariaLabel: 'Precise UTC timestamp',
              defaultValue: '09:45:12',
              includeSeconds: true,
              unitLabel: '24h UTC',
              focusedSegment: 'second',
            }),
            renderTimeInput(ctx, {
              id: 'sink-time-12h',
              ariaLabel: 'Local 12-hour time',
              hourCycle: 12,
              defaultValue: '07:15 PM',
              unitLabel: 'local',
            }),
          ]);
      },
    },
    {
      id: 'time-input-invalid-segments',
      title: 'Per-Segment Invalid Feedback',
      description:
        '26:15 flags only the hour segment invalid; 14:75 flags only the minute segment invalid.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-time-input-invalid')
          .gap(tokens.space.s10)
          .children([
            renderTimeInput(ctx, {
              id: 'sink-time-invalid-hour',
              ariaLabel: 'Invalid hour input',
              value: '26:15',
              unitLabel: '24h UTC',
            }),
            renderTimeInput(ctx, {
              id: 'sink-time-invalid-minute',
              ariaLabel: 'Invalid minute input',
              value: '14:75',
              unitLabel: '24h UTC',
            }),
          ]);
      },
    },
    {
      id: 'time-input-states',
      title: 'Read-Only, Disabled, and Compact Density',
      description:
        'Compares read-only and disabled time inputs (preserving value and units) alongside compact density.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-time-input-states')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([
            renderTimeInput(ctx, {
              id: 'sink-time-readonly',
              ariaLabel: 'Read-only time',
              value: '12:00',
              unitLabel: 'UTC',
              readOnly: true,
            }),
            renderTimeInput(ctx, {
              id: 'sink-time-disabled',
              ariaLabel: 'Disabled time',
              value: '23:59',
              unitLabel: '24h',
              disabled: true,
            }),
            renderTimeInput(ctx, {
              id: 'sink-time-compact',
              ariaLabel: 'Compact time',
              defaultValue: '16:20',
              unitLabel: '24h',
              density: 'compact',
            }),
          ]);
      },
    },
  ],
};
