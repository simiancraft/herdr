/**
 * Kitchen-sink catalogue scenes for `calendar`, demonstrating interactive
 * mission launch scheduling with today, selected, and unavailable dates,
 * min/max bounded month-boundary browsing, and read-only compact inspection.
 */

import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderCalendar } from './calendar.ts';

export const CALENDAR_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'calendar',
  title: 'Calendar',
  category: 'layers-and-collections',
  summary: 'Browse months and select a day with clear today, selected, and unavailable states.',
  parts: [
    'root',
    'header',
    'prevButton',
    'monthLabel',
    'nextButton',
    'grid',
    'weekdayRow',
    'weekday',
    'weekRow',
    'day',
    'todayMarker',
    'footer',
  ],
  scenes: [
    {
      id: 'calendar-mission-launch',
      title: 'Mission launch calendar',
      description:
        'Select an open launch day. Weekends and blackout dates are unavailable while today and the committed selection stay distinct.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        const legend = h_flex()
          .id('sink-cal-launch-legend')
          .gap(tokens.space.s10)
          .items_center()
          .children([
            div().text_color(tokens.colors.accent).child('Today: 2026-12-30'),
            div().text_color(tokens.colors.soft).child('Weekends and blackout days disabled'),
          ]);
        return renderCalendar(ctx, {
          id: 'sink-cal-launch',
          ariaLabel: 'Mission launch calendar',
          today: '2026-12-30',
          defaultValue: '2026-12-18',
          disabledDates: ['2026-12-24', '2026-12-25', '2026-12-31'],
          disableWeekends: true,
          footerZone: legend,
        });
      },
    },
    {
      id: 'calendar-bounded-window',
      title: 'Bounded release window',
      description:
        'Browse across the December to January boundary within a strict min and max release window.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCalendar(ctx, {
          id: 'sink-cal-window',
          ariaLabel: 'Release window calendar',
          today: '2026-12-30',
          defaultValue: '2026-12-29',
          min: '2026-12-20',
          max: '2027-01-14',
        }),
    },
    {
      id: 'calendar-readonly-compact',
      title: 'Read-only compact schedule',
      description:
        'Inspect dates at compact density without changing the committed schedule selection.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCalendar(ctx, {
          id: 'sink-cal-readonly',
          ariaLabel: 'Read-only schedule calendar',
          today: '2026-12-30',
          value: '2026-12-22',
          focusedDay: '2026-12-22',
          readOnly: true,
          density: 'compact',
        }),
    },
  ],
};
