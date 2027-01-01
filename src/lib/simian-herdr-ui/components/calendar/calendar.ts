/**
 * Headless `calendar` primitive and GPUI adapter renderer.
 *
 * Uses pure UTC helpers from `behaviors/virtualizer.ts` to render a 6x7 month
 * grid with month browsing, roving day focus across ArrowLeft, ArrowRight,
 * ArrowUp, ArrowDown, PageUp, PageDown, Home, and End, plus distinct today,
 * selected, outside-month, and unavailable day states.
 */

import { type Context, div, type KeyEvent, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  buildCalendarMonthGrid,
  CALENDAR_MONTH_NAMES,
  CALENDAR_WEEKDAY_SHORT,
  type CalendarDisableRules,
  isCalendarDateDisabled,
  stepCalendarIsoDate,
  stepCalendarMonth,
} from '../../behaviors/virtualizer.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createChangeDetails,
  createController,
} from '../../store.ts';

export type CalendarChangeReason = 'day-press' | 'day-key' | 'imperative';
export type CalendarMonthChangeReason =
  'prev-press' | 'next-press' | 'day-navigation' | 'imperative';

export interface CalendarMonthView {
  readonly year: number;
  readonly month: number;
}

interface CalendarDaySlotProps extends BaseSlotProps {
  readonly value: string;
  readonly inCurrentMonth: boolean;
}

interface CalendarIdSlotProps extends BaseSlotProps {
  readonly id: string;
}

interface CalendarMarkerSlotProps extends BaseSlotProps {
  readonly value: string;
}

interface CalendarRootPartState {
  readonly value: string | null;
  readonly viewYear: number;
  readonly viewMonth: number;
  readonly disabled: boolean;
  readonly readOnly: boolean;
}

interface CalendarDayPartState {
  readonly iso: string;
  readonly selected: boolean;
  readonly current: boolean;
  readonly muted: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly focused: boolean;
  readonly highlighted: boolean;
}

interface CalendarStoreState extends CalendarDisableRules {
  readonly value: string | null;
  readonly viewYear: number;
  readonly viewMonth: number;
  readonly focusedDate: string;
  readonly focusedKey: string | null;
  readonly today: string | null;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly ariaLabel: string;
}

export interface CalendarApi {
  readonly getValue: () => string | null;
  readonly getView: () => CalendarMonthView;
  readonly getFocusedDate: () => string;
  readonly isDateDisabled: (iso: string) => boolean;
  readonly canPreviousMonth: () => boolean;
  readonly canNextMonth: () => boolean;
  readonly selectDate: (
    iso: string | null,
    details?: ChangeDispatchOptions<CalendarChangeReason>,
  ) => boolean;
  readonly setMonth: (
    year: number,
    month: number,
    details?: ChangeDispatchOptions<CalendarMonthChangeReason>,
  ) => boolean;
  readonly previousMonth: (source?: ChangeSource) => boolean;
  readonly nextMonth: (source?: ChangeSource) => boolean;
  readonly focusDate: (iso: string) => string;
  readonly handleDayKeyDown: (fromIso: string, event: KitKeyEvent) => void;
  readonly handleGridKeyDown: (event: KitKeyEvent) => void;
}

export type CalendarController = ControllerHandle<CalendarApi>;

export interface CalendarOptions extends PrimitiveBaseOptions, CalendarDisableRules {
  readonly value?: string | null | undefined;
  readonly defaultValue?: string | null | undefined;
  readonly viewYear?: number | undefined;
  readonly defaultViewYear?: number | undefined;
  readonly viewMonth?: number | undefined;
  readonly defaultViewMonth?: number | undefined;
  readonly today?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onValueChange?:
    | ((value: string | null, details: ChangeDetails<CalendarChangeReason>) => void)
    | undefined;
  readonly onMonthChange?:
    | ((view: CalendarMonthView, details: ChangeDetails<CalendarMonthChangeReason>) => void)
    | undefined;
  readonly controller?: CalendarController | undefined;
}

export interface CalendarRenderOptions extends Omit<CalendarOptions, 'id'> {
  readonly id: string;
  readonly focusedDay?: string | undefined;
  readonly prevLabel?: string | undefined;
  readonly nextLabel?: string | undefined;
  readonly footerZone?: NativeElement | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly instance?: CalendarPrimitiveInstance | undefined;
}

const GRID_KEYS = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  'Enter',
  'Space',
] as const;

const WEEKDAY_NAMES: readonly string[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const KEY_ALIASES: Readonly<Record<string, string>> = {
  up: 'ArrowUp',
  arrowup: 'ArrowUp',
  down: 'ArrowDown',
  arrowdown: 'ArrowDown',
  left: 'ArrowLeft',
  arrowleft: 'ArrowLeft',
  right: 'ArrowRight',
  arrowright: 'ArrowRight',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  page_up: 'PageUp',
  pagedown: 'PageDown',
  page_down: 'PageDown',
  enter: 'Enter',
  return: 'Enter',
  space: 'Space',
  ' ': 'Space',
};

export const calendarPrimitive = definePrimitive({
  name: 'calendar',
  options: {
    value: 'value',
    defaultValue: 'value',
    viewYear: 'number',
    defaultViewYear: 'number',
    viewMonth: 'number',
    defaultViewMonth: 'number',
    today: 'string',
    min: 'string',
    max: 'string',
    disabledDates: 'value',
    disableWeekends: 'boolean',
    disabled: 'boolean',
    readOnly: 'boolean',
    ariaLabel: 'string',
    onValueChange: 'callback',
    onMonthChange: 'callback',
    controller: 'value',
  },
  state: (options: CalendarOptions): CalendarStoreState => {
    const value = options.value !== undefined ? options.value : (options.defaultValue ?? null);
    const today = normalizeIso(options.today);
    const anchor = parseIso(value ?? today ?? '2026-01-01');
    const viewYear = clampInt(options.viewYear ?? options.defaultViewYear ?? anchor.year, 1, 9999);
    const viewMonth = clampInt(
      options.viewMonth ?? options.defaultViewMonth ?? anchor.month,
      1,
      12,
    );
    return {
      ...syncFlags(options),
      value,
      viewYear,
      viewMonth,
      focusedDate: initialFocusIso(viewYear, viewMonth, value, today),
      focusedKey: null,
    };
  },
  controlled: ['value', 'viewYear', 'viewMonth'],
  sync: (options: CalendarOptions, prev: CalendarStoreState): Partial<CalendarStoreState> => {
    const viewYear =
      options.viewYear !== undefined ? clampInt(options.viewYear, 1, 9999) : prev.viewYear;
    const viewMonth =
      options.viewMonth !== undefined ? clampInt(options.viewMonth, 1, 12) : prev.viewMonth;
    const moved = viewYear !== prev.viewYear || viewMonth !== prev.viewMonth;
    return {
      ...syncFlags(options),
      ...(options.value !== undefined ? { value: options.value } : {}),
      viewYear,
      viewMonth,
      ...(moved ? { focusedDate: clampIsoToMonth(prev.focusedDate, viewYear, viewMonth) } : {}),
    };
  },
  api: (context): CalendarApi => {
    const change = createChange(context);
    const isDateDisabled = (iso: string): boolean => {
      const s = context.store.get();
      return s.disabled || isCalendarDateDisabled(iso, s);
    };
    const canStep = (delta: -1 | 1): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      if (
        (delta < 0 && s.viewYear <= 1 && s.viewMonth <= 1) ||
        (delta > 0 && s.viewYear >= 9999 && s.viewMonth >= 12)
      ) {
        return false;
      }
      const next = stepCalendarMonth(s.viewYear, s.viewMonth, delta);
      return !isMonthOutOfBounds(next.year, next.month, s.min, s.max);
    };
    const commitMonth = (
      year: number,
      month: number,
      nextFocused: string,
      keepKey: boolean,
      details?: ChangeDispatchOptions<CalendarMonthChangeReason>,
    ): boolean => {
      const s = context.store.get();
      const target = stepCalendarMonth(year, month, 0);
      if (s.disabled || isMonthOutOfBounds(target.year, target.month, s.min, s.max)) return false;
      if (target.year === s.viewYear && target.month === s.viewMonth) return false;
      const ev = createChangeDetails(details?.reason ?? 'imperative', details?.source);
      context.options().onMonthChange?.(target, ev);
      if (ev.canceled) return false;
      context.store.set({
        ...(!context.isControlled('viewYear') ? { viewYear: target.year } : {}),
        ...(!context.isControlled('viewMonth') ? { viewMonth: target.month } : {}),
        focusedDate: nextFocused,
        focusedKey: keepKey ? nextFocused : null,
      });
      return true;
    };
    const setMonth = (
      year: number,
      month: number,
      details?: ChangeDispatchOptions<CalendarMonthChangeReason>,
    ): boolean => {
      const target = stepCalendarMonth(year, month, 0);
      return commitMonth(
        target.year,
        target.month,
        clampIsoToMonth(context.store.get().focusedDate, target.year, target.month),
        false,
        details,
      );
    };
    const moveFocus = (nextIso: string, source: ChangeSource = 'keyboard'): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      const target = parseIso(nextIso);
      if (isMonthOutOfBounds(target.year, target.month, s.min, s.max)) return false;
      if (target.year !== s.viewYear || target.month !== s.viewMonth) {
        return commitMonth(target.year, target.month, nextIso, true, {
          reason: 'day-navigation',
          source,
        });
      }
      context.store.set({ focusedDate: nextIso, focusedKey: nextIso });
      return true;
    };
    const selectDate = (
      iso: string | null,
      details?: ChangeDispatchOptions<CalendarChangeReason>,
    ): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly || (iso !== null && isDateDisabled(iso))) return false;
      const changed = change('value', iso, details ?? { reason: 'imperative' });
      if (iso !== null) {
        const parsed = parseIso(iso);
        if (changed && (parsed.year !== s.viewYear || parsed.month !== s.viewMonth)) {
          commitMonth(parsed.year, parsed.month, iso, true, {
            reason: 'day-navigation',
            source: details?.source,
          });
        } else {
          context.store.set({ focusedDate: iso, focusedKey: iso });
        }
      }
      return changed;
    };
    const handleDayKeyDown = (fromIso: string, event: KitKeyEvent): void => {
      if (context.store.get().disabled) return;
      if (event.modifiers.alt || event.modifiers.control || event.modifiers.platform) return;
      const target = resolveNavTarget(fromIso, event.key, event.modifiers.shift);
      if (target !== null) {
        event.stopPropagation();
        moveFocus(target);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Space') {
        event.stopPropagation();
        if (!event.isHeld) selectDate(fromIso, { reason: 'day-key', source: 'keyboard' });
      }
    };
    const stepMonth = (
      delta: -1 | 1,
      reason: CalendarMonthChangeReason,
      source: ChangeSource,
    ): boolean => {
      if (!canStep(delta)) return false;
      const s = context.store.get();
      const target = stepCalendarMonth(s.viewYear, s.viewMonth, delta);
      return setMonth(target.year, target.month, { reason, source });
    };
    return {
      getValue: () => change.latest('value'),
      getView: () => ({ year: context.store.get().viewYear, month: context.store.get().viewMonth }),
      getFocusedDate: () => context.store.get().focusedDate,
      isDateDisabled,
      canPreviousMonth: () => canStep(-1),
      canNextMonth: () => canStep(1),
      selectDate,
      setMonth,
      previousMonth: (source: ChangeSource = 'pointer') => stepMonth(-1, 'prev-press', source),
      nextMonth: (source: ChangeSource = 'pointer') => stepMonth(1, 'next-press', source),
      focusDate: (iso: string) => {
        context.store.set({ focusedDate: iso, focusedKey: iso });
        return iso;
      },
      handleDayKeyDown,
      handleGridKeyDown: (event: KitKeyEvent) =>
        handleDayKeyDown(context.store.get().focusedDate, event),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, CalendarRootPartState>({
      role: 'group',
      state: projectRootState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        'data-value': s.value ?? '',
        'data-year': String(s.viewYear),
        'data-month': String(s.viewMonth),
        'data-focused-date': s.focusedDate,
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
      }),
    }),
    header: slot<BaseSlotProps, CalendarRootPartState>({
      role: 'presentation',
      state: projectRootState,
    }),
    prevButton: slot<BaseSlotProps, CalendarRootPartState>({
      role: 'button',
      focus: 'tab-stop',
      state: (s, { api }) => ({ ...projectRootState(s), disabled: !api.canPreviousMonth() }),
      attrs: (_s, { api }) => ({
        'aria-label': 'Previous month',
        ...(!api.canPreviousMonth() ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api }, event) => api.previousMonth(event?.source ?? 'pointer'),
    }),
    monthLabel: slot<BaseSlotProps, CalendarRootPartState>({
      role: 'heading',
      state: projectRootState,
      attrs: () => ({ 'aria-level': '2', 'aria-live': 'polite' }),
    }),
    nextButton: slot<BaseSlotProps, CalendarRootPartState>({
      role: 'button',
      focus: 'tab-stop',
      state: (s, { api }) => ({ ...projectRootState(s), disabled: !api.canNextMonth() }),
      attrs: (_s, { api }) => ({
        'aria-label': 'Next month',
        ...(!api.canNextMonth() ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api }, event) => api.nextMonth(event?.source ?? 'pointer'),
    }),
    grid: slot<BaseSlotProps, CalendarRootPartState>({
      role: 'grid',
      keys: GRID_KEYS,
      state: projectRootState,
      attrs: (s) => ({
        'aria-label': formatHeading(s.viewYear, s.viewMonth),
        'aria-rowcount': '7',
        'aria-colcount': '7',
        ...(s.readOnly ? { 'aria-readonly': 'true' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true' } : {}),
      }),
      on: { keyDown: (ev, { api }) => api.handleGridKeyDown(ev) },
    }),
    weekdayRow: slot<BaseSlotProps, CalendarRootPartState>({
      role: 'row',
      state: projectRootState,
      attrs: () => ({ 'aria-rowindex': '1' }),
    }),
    weekday: slot<CalendarIdSlotProps, CalendarRootPartState>({
      role: 'columnheader',
      props: { id: 'string' },
      state: projectRootState,
      attrs: (_s, { props }) => ({
        'aria-label': WEEKDAY_NAMES[Number.parseInt(props.id, 10)] ?? props.id,
      }),
    }),
    weekRow: slot<CalendarIdSlotProps, CalendarRootPartState>({
      role: 'row',
      props: { id: 'string' },
      state: projectRootState,
      attrs: (_s, { props }) => ({ 'aria-rowindex': String(Number.parseInt(props.id, 10) + 2) }),
    }),
    day: slot<CalendarDaySlotProps, CalendarDayPartState>({
      role: 'gridcell',
      focus: 'roving',
      props: { value: 'string', inCurrentMonth: 'boolean' },
      keys: GRID_KEYS,
      state: projectDayState,
      attrs: (s, { props, api }) => {
        const selected = s.value === props.value;
        const current = s.today !== null && s.today === props.value;
        const disabled = api.isDateDisabled(props.value);
        return {
          tabindex: s.focusedDate === props.value && !s.disabled ? '0' : '-1',
          'aria-label': props.value,
          'aria-selected': selected ? 'true' : 'false',
          'data-date': props.value,
          ...(current ? { 'aria-current': 'date', 'data-today': '' } : {}),
          ...(selected ? { 'data-selected': '' } : {}),
          ...(!props.inCurrentMonth ? { 'data-muted': '', 'data-outside-month': '' } : {}),
          ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
        };
      },
      press: ({ props, api }, ev) =>
        api.selectDate(props.value, { reason: 'day-press', source: ev?.source ?? 'pointer' }),
      on: {
        keyDown: (ev, { props, api }) => api.handleDayKeyDown(props.value, ev),
        focus: ({ props, api }) => {
          api.focusDate(props.value);
        },
      },
    }),
    todayMarker: slot<CalendarMarkerSlotProps, CalendarDayPartState>({
      role: 'presentation',
      props: { value: 'string' },
      present: (s, { props }) => s.today !== null && s.today === props.value,
      state: (s, { props, api }) =>
        projectDayState(s, { props: { value: props.value, inCurrentMonth: true }, api }),
    }),
    footer: slot<BaseSlotProps, CalendarRootPartState>({
      role: 'presentation',
      state: projectRootState,
    }),
  }),
  agent: { actions: ['selectDate', 'setMonth', 'previousMonth', 'nextMonth', 'focusDate'] },
});

type CalendarPrimitiveInstance = ReturnType<typeof calendarPrimitive.create>;

/** Creates an external imperative controller for a `calendar` instance. */
export function createCalendarController(): CalendarController {
  return createController<CalendarApi>();
}

/** Renders a `calendar` component into a GPUI `NativeElement` using the active skin. */
export function renderCalendar(
  context: KitRenderContext | undefined,
  options: CalendarRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    focusedDay,
    prevLabel,
    nextLabel,
    footerZone,
    tone,
    density,
    size,
    instance: exp,
    ...primOpts
  } = options;
  const instance = mountPrimitive(calendarPrimitive, primOpts, env, exp);
  const s = instance.getState();
  const notifyOnActivation =
    options.value !== undefined ||
    options.viewYear !== undefined ||
    options.viewMonth !== undefined;
  const shared = { instance, context, tone, density, size, notifyOnActivation };

  const headerEl = renderPart({
    ...shared,
    part: instance.part('header'),
    container: 'row',
    children: [
      renderPart({
        ...shared,
        part: instance.part('prevButton'),
        container: 'row',
        ...(prevLabel === undefined ? { glyphOrientation: 'left' } : { children: [prevLabel] }),
      }),
      renderPart({
        ...shared,
        part: instance.part('monthLabel'),
        container: 'row',
        children: [formatHeading(s.viewYear, s.viewMonth)],
      }),
      renderPart({
        ...shared,
        part: instance.part('nextButton'),
        container: 'row',
        ...(nextLabel === undefined ? { glyphOrientation: 'right' } : { children: [nextLabel] }),
      }),
    ],
  });

  const weekdayRowEl = renderPart({
    ...shared,
    part: instance.part('weekdayRow'),
    container: 'row',
    children: CALENDAR_WEEKDAY_SHORT.map((lbl, idx) =>
      renderPart({
        ...shared,
        part: instance.part('weekday', { id: String(idx) }),
        container: 'row',
        children: [lbl],
      }),
    ),
  });

  const weekRowEls = buildCalendarMonthGrid(s.viewYear, s.viewMonth).map((week, wIdx) =>
    renderPart({
      ...shared,
      part: instance.part('weekRow', { id: String(wIdx) }),
      container: 'row',
      children: week.map((cell) =>
        renderPart({
          ...shared,
          part: instance.part('day', { value: cell.iso, inCurrentMonth: cell.inCurrentMonth }),
          container: 'column',
          variant: cell.inCurrentMonth ? 'in-month' : 'outside',
          focused: focusedDay === cell.iso,
          children:
            s.today !== null && s.today === cell.iso
              ? [
                  String(cell.day),
                  renderPart({
                    ...shared,
                    part: instance.part('todayMarker', { value: cell.iso }),
                  }),
                ]
              : [String(cell.day)],
        }),
      ),
    }),
  );

  const gridPart = instance.part('grid');
  const gridEl = renderPart({
    ...shared,
    part: gridPart,
    container: 'column',
    children: [weekdayRowEl, ...weekRowEls],
  });
  if (gridEl !== null) {
    gridEl.on_key_down((keyEv: KeyEvent, cx: Context) => {
      const kitEv = toGridKeyEvent(keyEv, cx);
      const revBefore = instance.store.version();
      const prevFocused = instance.getState().focusedDate;
      gridPart.onKeyDown?.(kitEv);
      const nextFocused = instance.getState().focusedDate;
      if (nextFocused !== prevFocused) {
        const addr = formatPartAddress(instance.id, 'day', nextFocused);
        env.host?.focusPart(addr, cx);
        env.host?.recordInteraction(addr, 'keyboard');
      }
      if (
        (instance.store.version() !== revBefore ||
          (notifyOnActivation && kitEv.isPropagationStopped())) &&
        typeof cx.notify === 'function'
      ) {
        cx.notify();
      }
    });
  }

  const footerEl =
    footerZone !== undefined
      ? renderPart({
          ...shared,
          part: instance.part('footer'),
          container: 'row',
          children: [footerZone],
        })
      : null;
  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'column',
    children: [headerEl, gridEl, footerEl],
  });
  return rootEl ?? div().id(options.id);
}

function syncFlags(o: CalendarOptions) {
  return {
    today: normalizeIso(o.today),
    min: o.min,
    max: o.max,
    disabledDates: o.disabledDates,
    disableWeekends: o.disableWeekends === true,
    disabled: o.disabled === true,
    readOnly: o.readOnly === true,
    ariaLabel: o.ariaLabel ?? 'Calendar',
  };
}

function projectRootState(s: CalendarStoreState): CalendarRootPartState {
  return {
    value: s.value,
    viewYear: s.viewYear,
    viewMonth: s.viewMonth,
    disabled: s.disabled,
    readOnly: s.readOnly,
  };
}

function projectDayState(
  s: CalendarStoreState,
  ctx: { readonly props: CalendarDaySlotProps; readonly api: CalendarApi },
): CalendarDayPartState {
  const iso = ctx.props.value;
  const current = s.today !== null && s.today === iso;
  return {
    iso,
    selected: s.value === iso,
    current,
    muted: !ctx.props.inCurrentMonth,
    disabled: ctx.api.isDateDisabled(iso),
    readOnly: s.readOnly,
    focused: s.focusedKey === iso,
    highlighted: current,
  };
}

function resolveNavTarget(fromIso: string, key: string, shift: boolean): string | null {
  switch (key) {
    case 'ArrowLeft':
      return stepCalendarIsoDate(fromIso, -1);
    case 'ArrowRight':
      return stepCalendarIsoDate(fromIso, 1);
    case 'ArrowUp':
      return stepCalendarIsoDate(fromIso, -7);
    case 'ArrowDown':
      return stepCalendarIsoDate(fromIso, 7);
    case 'Home':
      return stepCalendarIsoDate(fromIso, -weekdayOf(fromIso));
    case 'End':
      return stepCalendarIsoDate(fromIso, 6 - weekdayOf(fromIso));
    case 'PageUp':
      return shiftIsoMonth(fromIso, shift ? -12 : -1);
    case 'PageDown':
      return shiftIsoMonth(fromIso, shift ? 12 : 1);
    default:
      return null;
  }
}

function formatHeading(year: number, month: number): string {
  return `${CALENDAR_MONTH_NAMES[month - 1] ?? 'January'} ${year}`;
}

function normalizeIso(raw: string | undefined): string | null {
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

function parseIso(iso: string): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
} {
  const p = iso.split('-').map((n) => Number.parseInt(n, 10));
  return {
    year: clampInt(p[0] ?? 2026, 1, 9999),
    month: clampInt(p[1] ?? 1, 1, 12),
    day: clampInt(p[2] ?? 1, 1, 31),
  };
}

function formatIso(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function clampInt(raw: number, min: number, max: number): number {
  return Number.isFinite(raw) ? Math.max(min, Math.min(max, Math.trunc(raw))) : min;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function weekdayOf(iso: string): number {
  const { year, month, day } = parseIso(iso);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function shiftIsoMonth(iso: string, deltaMonths: number): string {
  const { year, month, day } = parseIso(iso);
  const next = stepCalendarMonth(year, month, deltaMonths);
  return formatIso(next.year, next.month, Math.min(day, daysInMonth(next.year, next.month)));
}

function clampIsoToMonth(iso: string, year: number, month: number): string {
  return formatIso(year, month, Math.min(parseIso(iso).day, daysInMonth(year, month)));
}

function isMonthOutOfBounds(
  year: number,
  month: number,
  min: string | undefined,
  max: string | undefined,
): boolean {
  if (min !== undefined && formatIso(year, month, daysInMonth(year, month)) < min) return true;
  if (max !== undefined && formatIso(year, month, 1) > max) return true;
  return false;
}

function initialFocusIso(
  year: number,
  month: number,
  value: string | null,
  today: string | null,
): string {
  for (const candidate of [value, today]) {
    if (candidate !== null) {
      const p = parseIso(candidate);
      if (p.year === year && p.month === month) return candidate;
    }
  }
  return formatIso(year, month, 1);
}

function toGridKeyEvent(ev: KeyEvent, cx: Context): KitKeyEvent {
  let stopped = false;
  return {
    key: KEY_ALIASES[ev.key.toLowerCase()] ?? ev.key,
    keystroke: ev.keystroke,
    keyChar: ev.key_char,
    isHeld: ev.is_held === true,
    modifiers: {
      shift: ev.modifiers?.shift === true,
      control: ev.modifiers?.control === true,
      alt: ev.modifiers?.alt === true,
      platform: ev.modifiers?.platform === true,
    },
    stopPropagation: () => {
      stopped = true;
      cx.stop_propagation();
    },
    isPropagationStopped: () => stopped,
  };
}
