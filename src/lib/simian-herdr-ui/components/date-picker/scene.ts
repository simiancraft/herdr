/**
 * Kitchen-sink catalogue scenes for `date-picker`, demonstrating an open
 * coordinated field and calendar with today and blackout dates, closed bounded
 * min/max entry with per-segment invalid draft recovery, and read-only and
 * disabled pickers across regular and compact densities.
 */

import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderDatePicker } from './date-picker.ts';

export const DATE_PICKER_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'date-picker',
  title: 'Date Picker',
  category: 'layers-and-collections',
  summary:
    'Coordinate a segmented date field and an anchored calendar popover so both reflect one chosen date.',
  parts: ['root', 'fieldRow', 'trigger', 'surface', 'status'],
  scenes: [
    {
      id: 'date-picker-open-coordinated',
      title: 'Open Coordinated Date Picker',
      description:
        'Segmented Date Input and anchored Calendar both reflect 2026-12-18 alongside today (2026-12-30), weekends, and blackout dates.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const legend = h_flex()
          .id('sink-dp-open-legend')
          .gap(tokens.space.s8)
          .items_center()
          .children([
            div().text_color(tokens.colors.accent).child('Today: 2026-12-30'),
            div().text_color(tokens.colors.soft).child('Blackout: Dec 24, 25, and 31'),
          ]);
        return renderDatePicker(ctx, {
          id: 'sink-dp-open',
          ariaLabel: 'Launch date',
          today: '2026-12-30',
          defaultValue: '2026-12-18',
          defaultOpen: true,
          anchor: 'left_center',
          clearable: true,
          disabledDates: ['2026-12-24', '2026-12-25', '2026-12-31'],
          disableWeekends: true,
          calendarFooterZone: legend,
        });
      },
    },
    {
      id: 'date-picker-bounded-and-draft',
      title: 'Bounded Window and Invalid Draft Recovery',
      description:
        'Closed min/max bounded date picker alongside a picker showing per-segment invalid draft recovery without corrupting the calendar month.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-date-picker-bounded')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([
            renderDatePicker(ctx, {
              id: 'sink-dp-bounded',
              ariaLabel: 'Bounded release date',
              today: '2026-12-30',
              defaultValue: '2026-12-22',
              min: '2026-12-10',
              max: '2027-01-20',
              clearable: true,
            }),
            renderDatePicker(ctx, {
              id: 'sink-dp-draft-recovery',
              ariaLabel: 'Invalid draft recovery',
              today: '2026-12-30',
              defaultValue: '2026-12-18',
              defaultInputDraft: '2026-02-30',
              focusedSegment: 'day',
            }),
          ]);
      },
    },
    {
      id: 'date-picker-states-and-densities',
      title: 'Read-Only, Disabled, and Densities',
      description:
        'Shows read-only and disabled date pickers across regular and compact densities while keeping committed dates legible.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-date-picker-states')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([
            renderDatePicker(ctx, {
              id: 'sink-dp-readonly-regular',
              ariaLabel: 'Read-only regular date',
              today: '2026-12-30',
              value: '2026-12-18',
              readOnly: true,
              density: 'regular',
            }),
            renderDatePicker(ctx, {
              id: 'sink-dp-readonly-compact',
              ariaLabel: 'Read-only compact date',
              today: '2026-12-30',
              value: '2026-12-18',
              readOnly: true,
              density: 'compact',
            }),
            renderDatePicker(ctx, {
              id: 'sink-dp-disabled-regular',
              ariaLabel: 'Disabled regular date',
              today: '2026-12-30',
              value: '2026-12-18',
              disabled: true,
              density: 'regular',
            }),
            renderDatePicker(ctx, {
              id: 'sink-dp-disabled-compact',
              ariaLabel: 'Disabled compact date',
              today: '2026-12-30',
              value: '2026-12-18',
              disabled: true,
              density: 'compact',
            }),
          ]);
      },
    },
  ],
};
