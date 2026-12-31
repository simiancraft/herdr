/**
 * Kitchen-sink catalogue scenes for `date-input`, covering interactive roving
 * segments, per-segment invalid identification (Feb 30 day error vs month 14
 * error), min/max bounds, disabled/read-only, and compact vs regular density.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderDateInput } from './date-input.ts';

export const DATE_INPUT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'date-input',
  title: 'Date Input',
  category: 'text-entry',
  summary:
    'Segmented YYYY-MM-DD date entry with roving spinbutton focus, digit auto-advance, and per-segment invalid identification.',
  parts: ['root', 'field', 'segment', 'literal', 'clear', 'status'],
  scenes: [
    {
      id: 'date-input-interactive',
      title: 'Valid Date, Focused Segment & Clearable Entry',
      description:
        'Live segmented date input with roving ArrowLeft/ArrowRight navigation, ArrowUp/ArrowDown stepping, and optional clear control.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-date-input-interactive')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([
            renderDateInput(ctx, {
              id: 'sink-date-live',
              ariaLabel: 'Release date',
              defaultValue: '2026-12-30',
              clearable: true,
            }),
            renderDateInput(ctx, {
              id: 'sink-date-focused',
              ariaLabel: 'Focused month segment',
              value: '2026-06-15',
              focusedSegment: 'month',
            }),
            renderDateInput(ctx, {
              id: 'sink-date-empty',
              ariaLabel: 'Unfilled date',
              defaultValue: '',
            }),
          ]);
      },
    },
    {
      id: 'date-input-invalid-segments',
      title: 'Per-Segment Invalid Identification',
      description:
        '2026-02-30 flags only the day segment invalid; 2026-14-10 flags only the month segment invalid.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-date-input-invalid')
          .gap(tokens.space.s10)
          .children([
            renderDateInput(ctx, {
              id: 'sink-date-invalid-day',
              ariaLabel: 'Invalid February day',
              value: '2026-02-30',
            }),
            renderDateInput(ctx, {
              id: 'sink-date-invalid-month',
              ariaLabel: 'Invalid month number',
              value: '2026-14-10',
            }),
          ]);
      },
    },
    {
      id: 'date-input-bounds-and-states',
      title: 'Bounds, Read-Only, Disabled, and Densities',
      description:
        'Shows min/max range violation, read-only and disabled states with value intact, and compact vs regular density.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-date-input-states')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([
            renderDateInput(ctx, {
              id: 'sink-date-out-of-bounds',
              ariaLabel: 'Bounded date',
              value: '2025-01-01',
              min: '2026-01-01',
              max: '2026-12-31',
            }),
            renderDateInput(ctx, {
              id: 'sink-date-readonly',
              ariaLabel: 'Read-only date',
              value: '2026-12-30',
              readOnly: true,
            }),
            renderDateInput(ctx, {
              id: 'sink-date-disabled',
              ariaLabel: 'Disabled date',
              value: '2026-12-30',
              disabled: true,
            }),
            renderDateInput(ctx, {
              id: 'sink-date-compact',
              ariaLabel: 'Compact date',
              defaultValue: '2026-12-30',
              density: 'compact',
            }),
          ]);
      },
    },
  ],
};
