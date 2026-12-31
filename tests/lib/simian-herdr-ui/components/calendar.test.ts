import { describe, expect, test } from 'bun:test';
import type {
  CalendarApi,
  CalendarChangeReason,
  CalendarController,
  CalendarMonthChangeReason,
  CalendarMonthView,
  CalendarOptions,
  CalendarRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/calendar/calendar.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { calendarPrimitive, createCalendarController, renderCalendar } = await import(
  '../../../../src/lib/simian-herdr-ui/components/calendar/calendar.ts'
);
const { CALENDAR_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/calendar/scene.ts'
);
const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  isNodeDisabled,
  readLastCallArg,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/calendar', () => {
  test('renders a 6x7 grid with distinct today, selected, outside-month, unavailable, and single roving stop states', () => {
    const view = mountKit((ctx) =>
      renderCalendar(ctx, {
        id: 'cal-states',
        today: '2026-12-30',
        defaultValue: '2026-12-18',
        disabledDates: ['2026-12-24', '2026-12-25'],
        disableWeekends: true,
      }),
    );

    try {
      const root = view.root();
      expect(findNodesByRole(root, ['grid']).length).toBe(1);
      expect(findNodesByRole(root, ['columnheader']).length).toBe(7);
      expect(findNodesByRole(root, ['row']).length).toBe(7);
      const dayCells = findNodesByRole(root, ['gridcell']);
      expect(dayCells.length).toBe(42);

      const grid = findNodeById(root, 'cal-states-grid');
      expect(grid !== null && attrOfNode(grid, 'aria-label')).toBe('December 2026');

      const label = findNodeById(root, 'cal-states-monthLabel');
      expect(label !== null && collectNodeText(label).join('')).toBe('December 2026');

      const selectedDay = findNodeById(root, 'cal-states-day-2026-12-18');
      expect(selectedDay).not.toBeNull();
      if (selectedDay !== null) {
        expect(attrOfNode(selectedDay, 'aria-selected')).toBe('true');
        expect(attrOfNode(selectedDay, 'data-selected')).toBe('');
        expect(attrOfNode(selectedDay, 'aria-current')).toBeUndefined();
        expect(getPartMeta(selectedDay)?.skinStates).toContain('selected');
        expect(typeof readLastCallArg(selectedDay, 'font_family')).toBe('string');
      }

      const todayDay = findNodeById(root, 'cal-states-day-2026-12-30');
      expect(todayDay).not.toBeNull();
      if (todayDay !== null) {
        expect(attrOfNode(todayDay, 'aria-current')).toBe('date');
        expect(attrOfNode(todayDay, 'data-today')).toBe('');
        expect(attrOfNode(todayDay, 'aria-selected')).toBe('false');
        expect(getPartMeta(todayDay)?.skinStates).toContain('highlighted');
        expect(getPartMeta(todayDay)?.state.current).toBe(true);
      }
      expect(findNodesBySlot(root, 'calendar-todayMarker').length).toBe(1);

      const outsideDay = findNodeById(root, 'cal-states-day-2026-11-30');
      expect(outsideDay).not.toBeNull();
      if (outsideDay !== null) {
        expect(attrOfNode(outsideDay, 'data-muted')).toBe('');
        expect(attrOfNode(outsideDay, 'data-outside-month')).toBe('');
        expect(getPartMeta(outsideDay)?.state.muted).toBe(true);
      }

      const blackoutDay = findNodeById(root, 'cal-states-day-2026-12-25');
      const weekendDay = findNodeById(root, 'cal-states-day-2026-12-19');
      expect(blackoutDay !== null && isNodeDisabled(blackoutDay)).toBe(true);
      expect(blackoutDay !== null && attrOfNode(blackoutDay, 'aria-disabled')).toBe('true');
      expect(weekendDay !== null && isNodeDisabled(weekendDay)).toBe(true);

      const rovingStops = dayCells.filter((cell) => {
        const info = tabStopInfoOf(cell);
        return info.tabStop && info.tabIndex === 0;
      });
      expect(rovingStops.length).toBe(1);
      expect(rovingStops[0]?.idName).toBe('cal-states-day-2026-12-18');
    } finally {
      view.dispose();
    }
  });

  test('browses months via prevButton and nextButton, enforces min/max boundaries, and supports cancelable onMonthChange', () => {
    const months: Array<{ view: CalendarMonthView; reason: CalendarMonthChangeReason }> = [];
    let cancelNextMonth = false;

    const view = mountKit((ctx) =>
      renderCalendar(ctx, {
        id: 'cal-browse',
        today: '2026-12-30',
        defaultValue: '2026-12-22',
        min: '2026-12-15',
        max: '2027-01-10',
        onMonthChange: (nextView, details) => {
          if (cancelNextMonth) {
            details.cancel();
            return;
          }
          months.push({ view: nextView, reason: details.reason });
        },
      }),
    );

    try {
      const prevBtn = findNodeById(view.root(), 'cal-browse-prevButton');
      const nextBtn = findNodeById(view.root(), 'cal-browse-nextButton');
      expect(prevBtn !== null && attrOfNode(prevBtn, 'aria-label')).toBe('Previous month');
      expect(nextBtn !== null && attrOfNode(nextBtn, 'aria-label')).toBe('Next month');
      expect(prevBtn !== null && isNodeDisabled(prevBtn)).toBe(true);
      expect(nextBtn !== null && isNodeDisabled(nextBtn)).toBe(false);

      cancelNextMonth = true;
      view.click('cal-browse-nextButton');
      expect(attrOfNode(view.root(), 'data-month')).toBe('12');
      cancelNextMonth = false;

      view.click('cal-browse-nextButton');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2027');
      expect(attrOfNode(view.root(), 'data-month')).toBe('1');
      const labelAfterNext = findNodeById(view.root(), 'cal-browse-monthLabel');
      expect(labelAfterNext !== null && collectNodeText(labelAfterNext).join('')).toBe(
        'January 2027',
      );

      const prevInJan = findNodeById(view.root(), 'cal-browse-prevButton');
      const nextInJan = findNodeById(view.root(), 'cal-browse-nextButton');
      expect(prevInJan !== null && isNodeDisabled(prevInJan)).toBe(false);
      expect(nextInJan !== null && isNodeDisabled(nextInJan)).toBe(true);

      view.click('cal-browse-nextButton');
      expect(attrOfNode(view.root(), 'data-month')).toBe('1');

      view.click('cal-browse-prevButton');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2026');
      expect(attrOfNode(view.root(), 'data-month')).toBe('12');
      expect(months).toEqual([
        { view: { year: 2027, month: 1 }, reason: 'next-press' },
        { view: { year: 2026, month: 12 }, reason: 'prev-press' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('commits valid day selections, rejects unavailable dates, honors cancelable onValueChange, and steps month on outside-month click', () => {
    const selections: Array<{ value: string | null; reason: CalendarChangeReason }> = [];
    let cancelNext = false;

    const view = mountKit((ctx) =>
      renderCalendar(ctx, {
        id: 'cal-select',
        today: '2026-12-30',
        defaultValue: '2026-12-18',
        disabledDates: new Set(['2026-12-24']),
        disableWeekends: true,
        onValueChange: (val, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          selections.push({ value: val, reason: details.reason });
        },
      }),
    );

    try {
      view.click('cal-select-day-2026-12-24');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2026-12-18');

      view.click('cal-select-day-2026-12-19');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2026-12-18');

      cancelNext = true;
      view.click('cal-select-day-2026-12-21');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2026-12-18');
      cancelNext = false;

      view.click('cal-select-day-2026-12-21');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2026-12-21');

      view.click('cal-select-day-2027-01-01');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-01-01');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2027');
      expect(attrOfNode(view.root(), 'data-month')).toBe('1');

      expect(selections).toEqual([
        { value: '2026-12-21', reason: 'day-press' },
        { value: '2027-01-01', reason: 'day-press' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('navigates across days and month boundaries with ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Home, End, PageUp, PageDown, Enter, and Space', () => {
    const view = mountKit((ctx) =>
      renderCalendar(ctx, {
        id: 'cal-kbd',
        today: '2026-12-30',
        defaultValue: '2026-12-30',
      }),
    );

    try {
      view.focus('cal-kbd-day-2026-12-30');
      expect(view.focusedId()).toBe('cal-kbd-day-2026-12-30');

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('cal-kbd-day-2026-12-31');

      view.pressKey('ArrowRight');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2027');
      expect(attrOfNode(view.root(), 'data-month')).toBe('1');
      expect(view.focusedId()).toBe('cal-kbd-day-2027-01-01');

      view.pressKey('ArrowLeft');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2026');
      expect(attrOfNode(view.root(), 'data-month')).toBe('12');
      expect(view.focusedId()).toBe('cal-kbd-day-2026-12-31');

      view.pressKey('ArrowUp');
      expect(view.focusedId()).toBe('cal-kbd-day-2026-12-24');

      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('cal-kbd-day-2026-12-31');

      view.pressKey('Home');
      expect(view.focusedId()).toBe('cal-kbd-day-2026-12-27');

      view.pressKey('End');
      expect(view.focusedId()).toBe('cal-kbd-day-2027-01-02');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2027');
      expect(attrOfNode(view.root(), 'data-month')).toBe('1');

      view.pressKey('PageDown');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2027');
      expect(attrOfNode(view.root(), 'data-month')).toBe('2');
      expect(view.focusedId()).toBe('cal-kbd-day-2027-02-02');

      view.pressKey('Enter');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-02-02');

      view.pressKey('PageUp');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2027');
      expect(attrOfNode(view.root(), 'data-month')).toBe('1');
      expect(view.focusedId()).toBe('cal-kbd-day-2027-01-02');

      view.pressKey('Space');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-01-02');

      view.focus('cal-kbd-grid');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('cal-kbd-day-2027-01-03');
    } finally {
      view.dispose();
    }
  });

  test('clamps day of month when PageUp moves from March 31 into February', () => {
    const view = mountKit((ctx) =>
      renderCalendar(ctx, {
        id: 'cal-clamp',
        defaultValue: '2026-03-31',
      }),
    );

    try {
      view.focus('cal-clamp-day-2026-03-31');
      view.pressKey('PageUp');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2026');
      expect(attrOfNode(view.root(), 'data-month')).toBe('2');
      expect(view.focusedId()).toBe('cal-clamp-day-2026-02-28');
    } finally {
      view.dispose();
    }
  });

  test('enforces readOnly and disabled guards and supports external controller and controlled props', () => {
    const ro = mountKit((ctx) =>
      renderCalendar(ctx, {
        id: 'cal-ro',
        today: '2026-12-30',
        value: '2026-12-18',
        readOnly: true,
      }),
    );
    try {
      ro.click('cal-ro-day-2026-12-22');
      expect(attrOfNode(ro.root(), 'data-value')).toBe('2026-12-18');
      ro.click('cal-ro-nextButton');
      expect(attrOfNode(ro.root(), 'data-month')).toBe('1');
      expect(attrOfNode(ro.root(), 'data-year')).toBe('2027');
      ro.focus('cal-ro-day-2027-01-18');
      ro.pressKey('Enter');
      expect(attrOfNode(ro.root(), 'data-value')).toBe('2026-12-18');
    } finally {
      ro.dispose();
    }

    const dis = mountKit((ctx) =>
      renderCalendar(ctx, {
        id: 'cal-dis',
        today: '2026-12-30',
        defaultValue: '2026-12-18',
        disabled: true,
      }),
    );
    try {
      expect(attrOfNode(dis.root(), 'aria-disabled')).toBe('true');
      dis.click('cal-dis-nextButton');
      expect(attrOfNode(dis.root(), 'data-month')).toBe('12');
      dis.click('cal-dis-day-2026-12-21');
      expect(attrOfNode(dis.root(), 'data-value')).toBe('2026-12-18');
    } finally {
      dis.dispose();
    }

    const controller: CalendarController = createCalendarController();
    let controlledValue: string | null = '2026-12-10';
    let controlledYear = 2026;
    let controlledMonth = 12;

    const controlledOpts = (): CalendarRenderOptions => ({
      id: 'cal-ctrl',
      value: controlledValue,
      viewYear: controlledYear,
      viewMonth: controlledMonth,
      today: '2026-12-30',
      controller,
      onValueChange: (val) => {
        controlledValue = val;
      },
      onMonthChange: (next) => {
        controlledYear = next.year;
        controlledMonth = next.month;
      },
    });
    const baseOptsCheck: CalendarOptions = { id: 'cal-check', defaultValue: null };
    expect(baseOptsCheck.id).toBe('cal-check');

    const ctrlView = mountKit((ctx) => renderCalendar(ctx, controlledOpts()));
    try {
      const api: CalendarApi | null = controller.current();
      expect(api).not.toBeNull();
      controller.call((a) => a.selectDate('2026-12-15'));
      ctrlView.rerender();
      expect(attrOfNode(ctrlView.root(), 'data-value')).toBe('2026-12-15');

      controller.call((a) => a.setMonth(2027, 2));
      ctrlView.rerender();
      expect(attrOfNode(ctrlView.root(), 'data-year')).toBe('2027');
      expect(attrOfNode(ctrlView.root(), 'data-month')).toBe('2');
      expect(calendarPrimitive.definitionName).toBe('calendar');
    } finally {
      ctrlView.dispose();
    }
  });

  test('renders every scene in CALENDAR_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    expect(CALENDAR_CATALOGUE_ENTRY.id).toBe('calendar');
    expect(CALENDAR_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(CALENDAR_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of CALENDAR_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
