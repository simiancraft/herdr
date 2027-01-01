/**
 * Headless `date-picker` primitive and GPUI adapter renderer.
 *
 * Composes `renderDateInput`, `renderCalendar`, `createPopup`, and
 * `renderAnchoredPopup` so the segmented date field and anchored calendar
 * popover stay bidirectionally synchronized around one committed date while
 * preserving per-segment invalid draft feedback and clean Escape focus return.
 */

import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import { renderAnchoredPopup, restoreTriggerFocus } from '../../adapter/popup-host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type CalendarDisableRules,
  isCalendarDateDisabled,
  stepCalendarMonth,
} from '../../behaviors/calendar-month.ts';
import {
  type DateSegmentDraft,
  type DateSegmentKey,
  parseDateToSegments,
  validateDateSegments,
} from '../../behaviors/date-time-segments.ts';
import {
  createPopup,
  initialPopupState,
  type PopupAnchor,
  type PopupBehavior,
  type PopupBehaviorOptions,
  type PopupStateSlice,
  syncPopupState,
} from '../../behaviors/popup.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';
import {
  type CalendarChangeReason,
  type CalendarMonthView,
  renderCalendar,
} from '../calendar/calendar.ts';
import {
  type DateInputChangeReason,
  dateInputPrimitive,
  renderDateInput,
} from '../date-input/date-input.ts';

export type DatePickerChangeReason =
  'input-change' | 'step-key' | 'calendar-select' | 'clear-press' | 'imperative';

interface DatePickerStoreState extends PopupStateSlice, CalendarDisableRules {
  readonly value: string | null;
  readonly inputDraft: string;
  readonly unavailableMessage: string | null;
  readonly viewYear: number;
  readonly viewMonth: number;
  readonly today: string | null;
  readonly closeOnSelect: boolean;
  readonly clearable: boolean;
  readonly readOnly: boolean;
  readonly ariaLabel: string;
  readonly triggerAriaLabel: string;
}

type DatePickerRootPartState = {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly invalid: boolean;
  readonly hasValue: boolean;
  readonly anchor: PopupAnchor;
};
type DatePickerSurfacePartState = Pick<DatePickerRootPartState, 'open' | 'anchor'>;

export interface DatePickerApi
  extends Pick<
    PopupBehavior,
    'isOpen' | 'setOpen' | 'handleTriggerKeyDown' | 'handleSurfaceKeyDown' | 'handleOutsidePress'
  > {
  readonly getValue: () => string | null;
  readonly getInputDraft: () => string;
  readonly getView: () => CalendarMonthView;
  readonly isDateDisabled: (iso: string) => boolean;
  readonly setValue: (
    next: string | null,
    details?: ChangeDispatchOptions<DatePickerChangeReason>,
  ) => boolean;
  readonly setMonth: (year: number, month: number) => boolean;
  readonly open: PopupBehavior['openPopup'];
  readonly close: PopupBehavior['closePopup'];
  readonly toggle: PopupBehavior['togglePopup'];
  readonly clear: (details?: ChangeDispatchOptions<DatePickerChangeReason>) => boolean;
  readonly handleInputDraft: (
    raw: string,
    details?: ChangeDispatchOptions<DateInputChangeReason>,
  ) => boolean;
  readonly handleCalendarSelect: (
    iso: string | null,
    details?: ChangeDispatchOptions<CalendarChangeReason>,
  ) => boolean;
}

export type DatePickerController = ControllerHandle<DatePickerApi>;

export interface DatePickerOptions
  extends PrimitiveBaseOptions,
    PopupBehaviorOptions,
    CalendarDisableRules {
  readonly value?: string | null | undefined;
  readonly defaultValue?: string | null | undefined;
  readonly defaultInputDraft?: string | undefined;
  readonly today?: string | undefined;
  readonly closeOnSelect?: boolean | undefined;
  readonly clearable?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly triggerAriaLabel?: string | undefined;
  readonly onValueChange?:
    | ((value: string | null, details: ChangeDetails<DatePickerChangeReason>) => void)
    | undefined;
  readonly onReturnFocus?: ((targetId: string) => void) | undefined;
  readonly controller?: DatePickerController | undefined;
}

export interface DatePickerRenderOptions extends Omit<DatePickerOptions, 'id'> {
  readonly id: string;
  readonly triggerLabel?: string | undefined;
  readonly focusedSegment?: DateSegmentKey | undefined;
  readonly focusedTrigger?: boolean | undefined;
  readonly focusedDay?: string | undefined;
  readonly calendarFooterZone?: NativeElement | undefined;
  readonly showStatus?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly instance?: ReturnType<typeof datePickerPrimitive.create> | undefined;
}

const DEFAULT_TRIGGER_ARIA_LABEL = 'Choose date from calendar';
const DEFAULT_TRIGGER_GLYPH = '▦';

export const datePickerPrimitive = definePrimitive({
  name: 'date-picker',
  options: {
    value: 'value',
    defaultValue: 'value',
    defaultInputDraft: 'string',
    open: 'boolean',
    defaultOpen: 'boolean',
    disabled: 'boolean',
    readOnly: 'boolean',
    dismissOnEscape: 'boolean',
    dismissOnOutsidePress: 'boolean',
    anchor: 'string',
    today: 'string',
    min: 'string',
    max: 'string',
    disabledDates: 'value',
    disableWeekends: 'boolean',
    closeOnSelect: 'boolean',
    clearable: 'boolean',
    ariaLabel: 'string',
    triggerAriaLabel: 'string',
    onValueChange: 'callback',
    onOpenChange: 'callback',
    onReturnFocus: 'callback',
    controller: 'value',
  },
  state: (options: DatePickerOptions): DatePickerStoreState => {
    const rawInitial = options.value !== undefined ? options.value : (options.defaultValue ?? null);
    const value = normalizeValidIso(rawInitial);
    const inputDraft = options.defaultInputDraft ?? rawInitial ?? '';
    const view = resolveViewParts(
      value ?? normalizeValidIso(options.today ?? null) ?? '2026-01-01',
    );
    return {
      ...initialPopupState(options, 'bottom_left'),
      ...syncPickerFlags(options),
      returnFocusTarget: formatPartAddress(options.id ?? 'date-picker', 'trigger', ''),
      value,
      inputDraft,
      unavailableMessage: computeUnavailableMessage(inputDraft, options),
      viewYear: view.year,
      viewMonth: view.month,
    };
  },
  controlled: ['value', 'open'],
  sync: (options: DatePickerOptions, prev: DatePickerStoreState): Partial<DatePickerStoreState> => {
    const changed = options.value !== undefined && options.value !== prev.value;
    const nextVal = changed ? normalizeValidIso(options.value ?? null) : prev.value;
    const viewPatch = changed && nextVal !== null ? toViewSlice(resolveViewParts(nextVal)) : {};
    return {
      ...syncPopupState(options, 'bottom_left'),
      ...syncPickerFlags(options),
      ...(changed
        ? {
            value: nextVal,
            inputDraft: options.value ?? '',
            unavailableMessage: computeUnavailableMessage(options.value ?? '', options),
            ...viewPatch,
          }
        : {}),
    };
  },
  api: (context): DatePickerApi => {
    const change = createChange(context);
    const popup = createPopup(context, {
      openOnArrowKeys: true,
      onReturnFocus: (targetId) => context.options().onReturnFocus?.(targetId),
    });
    const setOpen: PopupBehavior['setOpen'] = (next, details, invokerTargetId) => {
      const s = context.store.get();
      return next && (s.disabled || s.readOnly)
        ? false
        : popup.setOpen(next, details, invokerTargetId);
    };
    const open: PopupBehavior['openPopup'] = (
      reason = 'imperative',
      source = 'programmatic',
      inv,
    ) => setOpen(true, { reason, source }, inv);
    const toggle: PopupBehavior['togglePopup'] = (
      reason = 'trigger-press',
      source = 'pointer',
      inv,
    ) => (popup.isOpen() ? popup.closePopup(reason, source) : open(reason, source, inv));

    const commitValue = (
      candidate: string | null,
      details: ChangeDispatchOptions<DatePickerChangeReason>,
    ): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      let resolved: string | null = null;
      if (candidate !== null) {
        const v = validateDateSegments(parseDateToSegments(candidate), { min: s.min, max: s.max });
        if (
          !(v.valid && v.complete && v.isoValue !== null) ||
          isCalendarDateDisabled(v.isoValue, s)
        ) {
          return false;
        }
        resolved = v.isoValue;
      }
      const nextDraft = resolved ?? '';
      const viewPatch = resolved !== null ? toViewSlice(resolveViewParts(resolved)) : {};
      if (change.latest('value') !== resolved && !change('value', resolved, details)) return false;
      context.store.set({ inputDraft: nextDraft, unavailableMessage: null, ...viewPatch });
      return true;
    };

    return {
      getValue: () => change.latest('value'),
      getInputDraft: () => context.store.get().inputDraft,
      getView: () => ({ year: context.store.get().viewYear, month: context.store.get().viewMonth }),
      isOpen: popup.isOpen,
      isDateDisabled: (iso: string) => {
        const s = context.store.get();
        return s.disabled || isCalendarDateDisabled(iso, s);
      },
      setValue: (next, details) => commitValue(next, details ?? { reason: 'imperative' }),
      setMonth: (year, month) => {
        const s = context.store.get();
        if (s.disabled) return false;
        const target = stepCalendarMonth(year, month, 0);
        if (target.year === s.viewYear && target.month === s.viewMonth) return false;
        context.store.set(toViewSlice(target));
        return true;
      },
      setOpen,
      open,
      close: popup.closePopup,
      toggle,
      clear: (details) =>
        commitValue(null, details ?? { reason: 'clear-press', source: 'pointer' }),
      handleInputDraft: (raw, details) => {
        const s = context.store.get();
        if (s.disabled || s.readOnly) return false;
        const reason = mapInputReason(details?.reason);
        const source = details?.source ?? 'keyboard';
        if (raw.trim().length === 0) return commitValue(null, { reason, source });
        const v = validateDateSegments(parseDateToSegments(raw), { min: s.min, max: s.max });
        if (!(v.valid && v.complete && v.isoValue !== null)) {
          context.store.set({ inputDraft: raw, unavailableMessage: null });
          return true;
        }
        if (isCalendarDateDisabled(v.isoValue, s)) {
          context.store.set({
            inputDraft: raw,
            unavailableMessage: `${v.isoValue} is unavailable`,
          });
          return true;
        }
        return commitValue(v.isoValue, { reason, source });
      },
      handleCalendarSelect: (iso, details) => {
        const s = context.store.get();
        if (s.disabled || s.readOnly) return false;
        const source = details?.source ?? 'pointer';
        if (!commitValue(iso, { reason: 'calendar-select', source })) return false;
        if (s.closeOnSelect && popup.isOpen()) popup.closePopup('item-select', source);
        return true;
      },
      handleTriggerKeyDown: (event, invokerTargetId) => {
        const s = context.store.get();
        return s.disabled || (!popup.isOpen() && s.readOnly)
          ? false
          : popup.handleTriggerKeyDown(event, invokerTargetId);
      },
      handleSurfaceKeyDown: popup.handleSurfaceKeyDown,
      handleOutsidePress: popup.handleOutsidePress,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, DatePickerRootPartState>({
      role: 'group',
      state: projectRootState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        'data-state': s.open ? 'open' : 'closed',
        'data-value': s.value ?? '',
        'data-year': String(s.viewYear),
        'data-month': String(s.viewMonth),
        ...(s.unavailableMessage !== null ? { 'aria-invalid': 'true', 'data-invalid': '' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
      }),
    }),
    fieldRow: slot<BaseSlotProps, DatePickerRootPartState>({
      role: 'presentation',
      state: projectRootState,
    }),
    trigger: slot<BaseSlotProps, DatePickerRootPartState>({
      role: 'button',
      focus: 'tab-stop',
      keys: ['Escape', 'ArrowDown', 'ArrowUp'],
      state: projectRootState,
      attrs: (s, { id }) => ({
        id: `${id}-trigger`,
        'aria-haspopup': 'dialog',
        'aria-expanded': s.open ? 'true' : 'false',
        ...(s.open ? { 'aria-controls': `${id}-surface` } : {}),
        'aria-label': s.triggerAriaLabel,
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
        'data-state': s.open ? 'open' : 'closed',
        'data-anchor': s.anchor,
      }),
      press: ({ api, id }, event) => {
        const source = event?.source ?? 'pointer';
        api.toggle(
          source === 'keyboard' ? 'trigger-key' : 'trigger-press',
          source,
          formatPartAddress(id, 'trigger', ''),
        );
      },
      on: {
        keyDown: (ev, { api, id }) =>
          api.handleTriggerKeyDown(ev, formatPartAddress(id, 'trigger', '')),
      },
    }),
    surface: slot<BaseSlotProps, DatePickerSurfacePartState>({
      role: 'dialog',
      present: (s) => s.open,
      keys: ['Escape'],
      state: (s) => ({ open: s.open, anchor: s.anchor }),
      attrs: (s, { id }) => ({
        id: `${id}-surface`,
        'aria-modal': 'false',
        'aria-label': `${s.ariaLabel} calendar`,
        'data-state': 'open',
        'data-anchor': s.anchor,
      }),
      on: { keyDown: (ev, { api }) => api.handleSurfaceKeyDown(ev) },
    }),
    status: slot<BaseSlotProps, DatePickerRootPartState>({
      role: 'status',
      present: (s) => s.unavailableMessage !== null,
      state: projectRootState,
      attrs: () => ({ 'aria-live': 'polite' }),
    }),
  }),
  agent: { actions: ['setValue', 'setMonth', 'open', 'close', 'toggle', 'clear'] },
});

/** Creates an external imperative controller for a `date-picker` instance. */
export function createDatePickerController(): DatePickerController {
  return createController<DatePickerApi>();
}

/** Renders a `date-picker` component into a GPUI `NativeElement` using the active skin. */
export function renderDatePicker(
  context: KitRenderContext | undefined,
  options: DatePickerRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    triggerLabel,
    focusedSegment,
    focusedTrigger,
    focusedDay,
    calendarFooterZone,
    showStatus,
    tooltip,
    tone,
    density,
    size,
    instance: explicitInstance,
    ...primOpts
  } = options;
  const instance = mountPrimitive(
    datePickerPrimitive,
    {
      ...primOpts,
      onReturnFocus: (targetAddress) => {
        restoreTriggerFocus(env.host, targetAddress);
        options.onReturnFocus?.(targetAddress);
      },
    },
    env,
    explicitInstance,
  );
  const s = instance.getState();
  const shared = { instance, context, tone, density, size };

  const dateInputOpts = {
    id: `${instance.id}-input`,
    defaultValue: s.inputDraft,
    min: s.min,
    max: s.max,
    clearable: s.clearable,
    disabled: s.disabled,
    readOnly: s.readOnly,
    ariaLabel: s.ariaLabel,
    onValueChange: (rawValue: string, details: ChangeDetails<DateInputChangeReason>) => {
      if (isPartialSegmentEntry(dateInputInstance.api.getDraft(), rawValue, details.reason)) {
        instance.store.set({ inputDraft: rawValue, unavailableMessage: null });
        return;
      }
      if (!instance.api.handleInputDraft(rawValue, details)) details.cancel();
    },
  };
  const dateInputInstance = mountPrimitive(dateInputPrimitive, dateInputOpts, env);
  if (dateInputInstance.getState().value !== s.inputDraft) {
    dateInputInstance.store.set({ value: s.inputDraft, draft: parseDateToSegments(s.inputDraft) });
  }

  const dateInputEl = renderDateInput(context, {
    ...dateInputOpts,
    focusedSegment,
    showStatus,
    tone,
    density,
    size,
    instance: dateInputInstance,
  });
  const triggerEl = renderPart({
    ...shared,
    part: instance.part('trigger'),
    container: 'row',
    focused: focusedTrigger,
    notifyOnActivation: true,
    children: [triggerLabel ?? DEFAULT_TRIGGER_GLYPH],
  });
  const renderSurface = s.open && env.anchorVisible;
  const calendarEl = renderSurface
    ? renderCalendar(context, {
        id: `${instance.id}-calendar`,
        ariaLabel: `${s.ariaLabel} calendar`,
        value: s.value,
        viewYear: s.viewYear,
        viewMonth: s.viewMonth,
        today: s.today ?? undefined,
        min: s.min,
        max: s.max,
        disabledDates: s.disabledDates,
        disableWeekends: s.disableWeekends,
        disabled: s.disabled,
        readOnly: s.readOnly,
        focusedDay,
        footerZone: calendarFooterZone,
        tone,
        density,
        size,
        onValueChange: (nextIso, details) => {
          if (!instance.api.handleCalendarSelect(nextIso, details)) details.cancel();
        },
        onMonthChange: (nextView) => instance.api.setMonth(nextView.year, nextView.month),
      })
    : null;
  const surfaceEl = renderSurface
    ? renderPart({
        ...shared,
        part: instance.part('surface'),
        container: 'column',
        variant: s.anchor,
        notifyOnActivation: true,
        children: calendarEl !== null ? [calendarEl] : [],
      })
    : null;
  const anchoredPopupEl = renderAnchoredPopup({
    motion: { owner: instance, env },
    id: `${instance.id}-popup`,
    trigger: triggerEl ?? div().id(`${instance.id}-trigger-fallback`),
    open: s.open,
    surface: surfaceEl,
    anchor: s.anchor,
    dismissOnOutsidePress: s.dismissOnOutsidePress,
    onOutsidePress: () => instance.api.handleOutsidePress(),
  });
  const fieldRowEl = renderPart({
    ...shared,
    part: instance.part('fieldRow'),
    container: 'row',
    children: [dateInputEl, anchoredPopupEl],
  });
  const statusEl =
    showStatus !== false
      ? renderPart({
          ...shared,
          part: instance.part('status'),
          children: s.unavailableMessage !== null ? [s.unavailableMessage] : [],
        })
      : null;

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      tooltip,
      children: [fieldRowEl, statusEl],
    }) ?? div().id(options.id)
  );
}

function syncPickerFlags(o: DatePickerOptions) {
  return {
    today: normalizeValidIso(o.today ?? null),
    min: o.min,
    max: o.max,
    disabledDates: o.disabledDates,
    disableWeekends: o.disableWeekends === true,
    closeOnSelect: o.closeOnSelect !== false,
    clearable: o.clearable === true,
    readOnly: o.readOnly === true,
    ariaLabel: o.ariaLabel ?? 'Date',
    triggerAriaLabel: o.triggerAriaLabel ?? DEFAULT_TRIGGER_ARIA_LABEL,
  };
}

function projectRootState(s: DatePickerStoreState): DatePickerRootPartState {
  return {
    open: s.open,
    disabled: s.disabled,
    readOnly: s.readOnly,
    invalid: s.unavailableMessage !== null,
    hasValue: s.value !== null,
    anchor: s.anchor,
  };
}

function normalizeValidIso(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || raw.trim().length === 0) return null;
  const v = validateDateSegments(parseDateToSegments(raw));
  return v.valid && v.complete && v.isoValue !== null ? v.isoValue : null;
}

function computeUnavailableMessage(raw: string, rules: CalendarDisableRules): string | null {
  const iso = normalizeValidIso(raw);
  if (iso === null) return null;
  if (!validateDateSegments(parseDateToSegments(iso), { min: rules.min, max: rules.max }).valid) {
    return null;
  }
  return isCalendarDateDisabled(iso, rules) ? `${iso} is unavailable` : null;
}

function resolveViewParts(iso: string): CalendarMonthView {
  const p = iso.split('-').map((n) => Number.parseInt(n, 10));
  return {
    year: Number.isFinite(p[0]) ? Math.max(1, Math.min(9999, p[0] ?? 2026)) : 2026,
    month: Number.isFinite(p[1]) ? Math.max(1, Math.min(12, p[1] ?? 1)) : 1,
  };
}

function toViewSlice(view: CalendarMonthView) {
  return { viewYear: view.year, viewMonth: view.month };
}

function mapInputReason(reason: DateInputChangeReason | undefined): DatePickerChangeReason {
  if (reason === 'clear-press' || reason === 'step-key' || reason === 'imperative') return reason;
  return 'input-change';
}

function isPartialSegmentEntry(
  prev: DateSegmentDraft,
  raw: string,
  reason: DateInputChangeReason,
): boolean {
  if (reason !== 'input-change' || raw.length !== 10) return false;
  const nextY = raw.slice(0, 4);
  const nextM = raw.slice(5, 7);
  const nextD = raw.slice(8, 10);
  if (nextY.startsWith('0') && prev.year.length !== 3 && nextY !== prev.year) return true;
  if (nextM === '01' && prev.month !== '0' && prev.month !== '01') return true;
  return (
    (nextD === '01' || nextD === '02' || nextD === '03') && prev.day !== '0' && prev.day !== nextD
  );
}
