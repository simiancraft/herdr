import { describe, expect, test } from 'bun:test';
import type { PopupChangeReason } from '../../../../src/lib/simian-herdr-ui/behaviors/popup.ts';
import type {
  DatePickerApi,
  DatePickerChangeReason,
  DatePickerController,
  DatePickerOptions,
  DatePickerRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/date-picker/date-picker.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { createDatePickerController, datePickerPrimitive, renderDatePicker } = await import(
  '../../../../src/lib/simian-herdr-ui/components/date-picker/date-picker.ts'
);
const { DATE_PICKER_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/date-picker/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/date-picker', () => {
  test('coordinates Calendar day selection with Date Input, closes on select, and restores focus to trigger', () => {
    const valueEvents: Array<{ value: string | null; reason: DatePickerChangeReason }> = [];
    const openEvents: Array<{ open: boolean; reason: PopupChangeReason }> = [];
    const returnedFocus: string[] = [];

    const view = mountKit((ctx) =>
      renderDatePicker(ctx, {
        id: 'dp-sync',
        ariaLabel: 'Launch date',
        today: '2026-12-30',
        defaultValue: '2026-12-18',
        clearable: true,
        onValueChange: (val, details) => {
          valueEvents.push({ value: val, reason: details.reason });
        },
        onOpenChange: (open, details) => {
          openEvents.push({ open, reason: details.reason });
        },
        onReturnFocus: (targetId) => {
          returnedFocus.push(targetId);
        },
      }),
    );

    try {
      expect(datePickerPrimitive.definitionName).toBe('date-picker');
      const triggerAddress = formatPartAddress('dp-sync', 'trigger', '');
      const trigger = findNodeById(view.root(), 'dp-sync-trigger');
      expect(trigger).not.toBeNull();
      if (trigger === null) return;

      expect(roleOfNode(trigger)).toBe('button');
      expect(gpuiRoleOfNode(trigger)).toBe('button');
      expect(attrOfNode(trigger, 'aria-haspopup')).toBe('dialog');
      expect(attrOfNode(trigger, 'aria-expanded')).toBe('false');
      expect(attrOfNode(trigger, 'aria-label')).toBe('Choose date from calendar');
      expect(findNodeById(view.root(), 'dp-sync-surface')).toBeNull();

      view.click('dp-sync-trigger');
      const surface = findNodeById(view.root(), 'dp-sync-surface');
      expect(surface).not.toBeNull();
      if (surface !== null) {
        expect(roleOfNode(surface)).toBe('dialog');
        expect(attrOfNode(surface, 'aria-modal')).toBe('false');
      }
      const selectedDay = findNodeById(view.root(), 'dp-sync-calendar-day-2026-12-18');
      expect(selectedDay !== null && attrOfNode(selectedDay, 'aria-selected')).toBe('true');

      view.click('dp-sync-calendar-day-2026-12-22');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2026-12-22');
      expect(findNodeById(view.root(), 'dp-sync-surface')).toBeNull();
      expect(view.focusedId()).toBe('dp-sync-trigger');
      expect(view.host.focusedPartAddress()).toBe(triggerAddress);

      const inputNode = findNodeById(view.root(), 'dp-sync-input');
      expect(inputNode !== null && attrOfNode(inputNode, 'data-value')).toBe('2026-12-22');
      const daySegment = findNodeById(view.root(), 'dp-sync-input-segment-day');
      expect(daySegment !== null && attrOfNode(daySegment, 'aria-valuetext')).toBe('22');

      expect(valueEvents).toEqual([{ value: '2026-12-22', reason: 'calendar-select' }]);
      expect(openEvents).toEqual([
        { open: true, reason: 'trigger-press' },
        { open: false, reason: 'item-select' },
      ]);
      expect(returnedFocus).toEqual([triggerAddress]);
    } finally {
      view.dispose();
    }
  });

  test('editing Date Input updates Calendar selected day and displayed month while keeping invalid drafts isolated', () => {
    const view = mountKit((ctx) =>
      renderDatePicker(ctx, {
        id: 'dp-input-sync',
        today: '2026-12-30',
        defaultValue: '2026-12-18',
        defaultOpen: true,
        closeOnSelect: false,
        clearable: true,
      }),
    );

    try {
      view.focus('dp-input-sync-input-segment-month');
      view.pressKey('5');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2026-05-18');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2026');
      expect(attrOfNode(view.root(), 'data-month')).toBe('5');
      const mayLabel = findNodeById(view.root(), 'dp-input-sync-calendar-monthLabel');
      expect(mayLabel !== null && collectNodeText(mayLabel).join('')).toBe('May 2026');
      const mayDay = findNodeById(view.root(), 'dp-input-sync-calendar-day-2026-05-18');
      expect(mayDay !== null && attrOfNode(mayDay, 'aria-selected')).toBe('true');

      view.focus('dp-input-sync-input-segment-year');
      view.pressKey('2');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2026');
      expect(attrOfNode(view.root(), 'data-month')).toBe('5');
      view.pressKey('0');
      view.pressKey('2');
      view.pressKey('7');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-05-18');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2027');
      const may2027Label = findNodeById(view.root(), 'dp-input-sync-calendar-monthLabel');
      expect(may2027Label !== null && collectNodeText(may2027Label).join('')).toBe('May 2027');

      view.focus('dp-input-sync-input-segment-month');
      view.pressKey('0');
      view.pressKey('2');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-02-18');
      expect(attrOfNode(view.root(), 'data-month')).toBe('2');

      view.focus('dp-input-sync-input-segment-day');
      view.pressKey('3');
      view.pressKey('0');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-02-18');
      expect(attrOfNode(view.root(), 'data-year')).toBe('2027');
      expect(attrOfNode(view.root(), 'data-month')).toBe('2');
      const invalidDaySeg = findNodeById(view.root(), 'dp-input-sync-input-segment-day');
      const validMonthSeg = findNodeById(view.root(), 'dp-input-sync-input-segment-month');
      expect(invalidDaySeg !== null && attrOfNode(invalidDaySeg, 'aria-invalid')).toBe('true');
      expect(validMonthSeg !== null && attrOfNode(validMonthSeg, 'aria-invalid')).toBeUndefined();

      view.click('dp-input-sync-calendar-day-2027-02-24');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-02-24');
      expect(findNodeById(view.root(), 'dp-input-sync-surface')).not.toBeNull();
      const recoveredDaySeg = findNodeById(view.root(), 'dp-input-sync-input-segment-day');
      expect(
        recoveredDaySeg !== null && attrOfNode(recoveredDaySeg, 'aria-invalid'),
      ).toBeUndefined();
      expect(recoveredDaySeg !== null && attrOfNode(recoveredDaySeg, 'aria-valuetext')).toBe('24');

      view.click('dp-input-sync-input-clear');
      expect(attrOfNode(view.root(), 'data-value')).toBe('');
      const unselectedDay = findNodeById(view.root(), 'dp-input-sync-calendar-day-2027-02-24');
      expect(unselectedDay !== null && attrOfNode(unselectedDay, 'aria-selected')).toBe('false');
    } finally {
      view.dispose();
    }
  });

  test('rejects unavailable blackout dates and weekends across Calendar and Date Input', () => {
    const committed: Array<string | null> = [];
    const view = mountKit((ctx) =>
      renderDatePicker(ctx, {
        id: 'dp-unavail',
        today: '2026-12-30',
        defaultValue: '2026-12-18',
        defaultOpen: true,
        disabledDates: ['2026-12-24', '2026-12-25'],
        disableWeekends: true,
        onValueChange: (val) => {
          committed.push(val);
        },
      }),
    );

    try {
      view.click('dp-unavail-calendar-day-2026-12-25');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2026-12-18');
      expect(findNodeById(view.root(), 'dp-unavail-surface')).not.toBeNull();

      view.click('dp-unavail-calendar-day-2026-12-19');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2026-12-18');

      view.focus('dp-unavail-input-segment-day');
      view.pressKey('2');
      view.pressKey('5');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2026-12-18');
      expect(attrOfNode(view.root(), 'aria-invalid')).toBe('true');
      const statusNode = findNodeById(view.root(), 'dp-unavail-status');
      expect(statusNode !== null && collectNodeText(statusNode).join('')).toBe(
        '2026-12-25 is unavailable',
      );
      expect(committed).toEqual([]);

      view.focus('dp-unavail-input-segment-day');
      view.pressKey('2');
      view.pressKey('2');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2026-12-22');
      expect(findNodeById(view.root(), 'dp-unavail-status')).toBeNull();
      expect(committed).toEqual(['2026-12-22']);
    } finally {
      view.dispose();
    }
  });

  test('dismisses open Calendar popover on Escape with focus restored to trigger and supports outside press', () => {
    const triggerAddress = formatPartAddress('dp-esc', 'trigger', '');
    const returnedTo: string[] = [];

    const view = mountKit((ctx) =>
      renderDatePicker(ctx, {
        id: 'dp-esc',
        today: '2026-12-30',
        defaultValue: '2026-12-18',
        onReturnFocus: (targetId) => {
          returnedTo.push(targetId);
        },
      }),
    );

    try {
      view.focus('dp-esc-trigger');
      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'dp-esc-surface')).not.toBeNull();

      view.focus('dp-esc-calendar-day-2026-12-18');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('dp-esc-calendar-day-2026-12-19');

      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'dp-esc-surface')).toBeNull();
      expect(view.focusedId()).toBe('dp-esc-trigger');
      expect(view.host.focusedPartAddress()).toBe(triggerAddress);
      expect(returnedTo).toEqual([triggerAddress]);

      view.pressKey('ArrowDown');
      const surface = findNodeById(view.root(), 'dp-esc-surface');
      expect(surface).not.toBeNull();
      const outHandler =
        surface !== null ? readLastCallArg(surface, 'on_mouse_down_out') : undefined;
      expect(typeof outHandler).toBe('function');
      (outHandler as (ev: unknown, cx: unknown) => void)({}, makeFakeContext());
      view.rerender();
      expect(findNodeById(view.root(), 'dp-esc-surface')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('supports controlled value and open, cancelable callbacks, and external controller', () => {
    const controller: DatePickerController = createDatePickerController();
    let controlledValue: string | null = '2026-12-18';
    let controlledOpen = false;
    let cancelValue = true;
    let cancelOpen = true;

    const buildOpts = (): DatePickerRenderOptions => ({
      id: 'dp-ctrl',
      value: controlledValue,
      open: controlledOpen,
      today: '2026-12-30',
      controller,
      onValueChange: (nextVal, details) => {
        if (cancelValue) {
          details.cancel();
          return;
        }
        controlledValue = nextVal;
      },
      onOpenChange: (nextOpen, details) => {
        if (cancelOpen) {
          details.cancel();
          return;
        }
        controlledOpen = nextOpen;
      },
    });
    const baseOptsCheck: DatePickerOptions = { id: 'dp-opts-check', defaultValue: null };
    expect(baseOptsCheck.id).toBe('dp-opts-check');

    const view = mountKit((ctx) => renderDatePicker(ctx, buildOpts()));

    try {
      const api: DatePickerApi | null = controller.current();
      expect(api).not.toBeNull();

      view.click('dp-ctrl-trigger');
      expect(controlledOpen).toBe(false);
      expect(findNodeById(view.root(), 'dp-ctrl-surface')).toBeNull();

      cancelOpen = false;
      view.click('dp-ctrl-trigger');
      expect(controlledOpen).toBe(true);
      expect(findNodeById(view.root(), 'dp-ctrl-surface')).not.toBeNull();

      view.click('dp-ctrl-calendar-day-2026-12-22');
      expect(controlledValue).toBe('2026-12-18');
      expect(controlledOpen).toBe(true);

      view.focus('dp-ctrl-input-segment-day');
      view.pressKey('ArrowUp');
      expect(controlledValue).toBe('2026-12-18');
      const inputAfterCancel = findNodeById(view.root(), 'dp-ctrl-input');
      expect(inputAfterCancel !== null && attrOfNode(inputAfterCancel, 'data-value')).toBe(
        '2026-12-18',
      );

      cancelValue = false;
      view.click('dp-ctrl-calendar-day-2026-12-22');
      expect(controlledValue).toBe('2026-12-22');
      expect(controlledOpen).toBe(false);
      expect(findNodeById(view.root(), 'dp-ctrl-surface')).toBeNull();

      controller.call((a) => a.setValue('2027-01-15'));
      view.rerender();
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-01-15');
      expect(controller.call((a) => a.getView())).toEqual({ year: 2027, month: 1 });

      controller.call((a) => a.setMonth(2027, 3));
      view.rerender();
      expect(controller.call((a) => a.getView())).toEqual({ year: 2027, month: 3 });

      controller.call((a) => a.clear());
      view.rerender();
      expect(attrOfNode(view.root(), 'data-value')).toBe('');
    } finally {
      view.dispose();
    }
  });

  test('enforces readOnly and disabled guards across trigger, Date Input, Calendar, and controller', () => {
    const roController = createDatePickerController();
    const roView = mountKit((ctx) =>
      renderDatePicker(ctx, {
        id: 'dp-ro',
        today: '2026-12-30',
        defaultValue: '2026-12-18',
        readOnly: true,
        controller: roController,
      }),
    );

    try {
      roView.click('dp-ro-trigger');
      expect(findNodeById(roView.root(), 'dp-ro-surface')).toBeNull();

      roView.focus('dp-ro-input-segment-day');
      roView.pressKey('ArrowUp');
      expect(attrOfNode(roView.root(), 'data-value')).toBe('2026-12-18');
      expect(roController.call((a) => a.setValue('2026-12-22'))).toBe(false);
    } finally {
      roView.dispose();
    }

    const roOpenView = mountKit((ctx) =>
      renderDatePicker(ctx, {
        id: 'dp-ro-open',
        today: '2026-12-30',
        value: '2026-12-18',
        defaultOpen: true,
        readOnly: true,
      }),
    );
    try {
      roOpenView.click('dp-ro-open-calendar-day-2026-12-22');
      expect(attrOfNode(roOpenView.root(), 'data-value')).toBe('2026-12-18');
      expect(findNodeById(roOpenView.root(), 'dp-ro-open-surface')).not.toBeNull();
    } finally {
      roOpenView.dispose();
    }

    const disController = createDatePickerController();
    const disView = mountKit((ctx) =>
      renderDatePicker(ctx, {
        id: 'dp-dis',
        today: '2026-12-30',
        defaultValue: '2026-12-18',
        disabled: true,
        controller: disController,
      }),
    );

    try {
      expect(attrOfNode(disView.root(), 'aria-disabled')).toBe('true');
      const trigger = findNodeById(disView.root(), 'dp-dis-trigger');
      expect(trigger !== null && tabStopInfoOf(trigger).tabStop).toBe(false);
      disView.click('dp-dis-trigger');
      expect(findNodeById(disView.root(), 'dp-dis-surface')).toBeNull();
      expect(disController.call((a) => a.open())).toBe(false);
      expect(disController.call((a) => a.setValue('2026-12-22'))).toBe(false);
    } finally {
      disView.dispose();
    }
  });

  test('applies neutral skin tokens and renders every DATE_PICKER_CATALOGUE_ENTRY scene cleanly across densities', () => {
    const tokens = resolveKitTokens();
    const surfaceStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'date-picker',
      part: 'surface',
      variant: 'bottom_left',
    });
    expect(surfaceStyle.bg).toBe(tokens.colors.popover);
    expect(surfaceStyle.borderColor).toBe(tokens.colors.edge);

    const compactTrigger = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'date-picker',
      part: 'trigger',
      density: 'compact',
      states: ['focused'],
    });
    expect(compactTrigger.height).toBe(tokens.density.compact.hitH);
    expect(compactTrigger.focusRing?.frameColor).toBe(tokens.colors.focusRing);

    expect(DATE_PICKER_CATALOGUE_ENTRY.id).toBe('date-picker');
    expect(DATE_PICKER_CATALOGUE_ENTRY.title).toBe('Date Picker');
    expect(DATE_PICKER_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(DATE_PICKER_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const density of ['regular', 'compact'] as const) {
      for (const scene of DATE_PICKER_CATALOGUE_ENTRY.scenes) {
        const view = mountKit((ctx) => scene.render(ctx), { density });
        try {
          expect(view.root().childNodes.length).toBeGreaterThan(0);
          expect(findDuplicateIds(view.root())).toEqual([]);
        } finally {
          view.dispose();
        }
      }
    }
  });
});
