/**
 * Headless `date-input` primitive and GPUI adapter renderer.
 *
 * Composes `behaviors/date-time-segments.ts` with `createRovingFocus` across
 * `year`, `month`, and `day` spinbutton segments separated by `-` literals.
 * Preserves user-typed drafts and flags only the specific invalid segment(s).
 */

import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  appendDateSegmentDigit,
  DATE_SEGMENT_ORDER,
  type DateSegmentDraft,
  type DateSegmentKey,
  type DateSegmentValidation,
  daysInCalendarMonth,
  formatDateSegments,
  parseDateToSegments,
  stepDateSegment,
  validateDateSegments,
} from '../../behaviors/date-time-segments.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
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
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

export type DateInputChangeReason = 'input-change' | 'step-key' | 'clear-press' | 'imperative';

interface DateSegmentSlotProps extends BaseSlotProps {
  readonly id: DateSegmentKey;
}

interface DateLiteralSlotProps extends BaseSlotProps {
  readonly id: string;
}

interface DateInputRootPartState {
  readonly valid: boolean;
  readonly invalid: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly hasValue: boolean;
}

interface DateInputSegmentPartState {
  readonly segment: DateSegmentKey;
  readonly invalid: boolean;
  readonly focused: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly empty: boolean;
}

interface DateInputStoreState {
  readonly value: string;
  readonly draft: DateSegmentDraft;
  readonly min: string | undefined;
  readonly max: string | undefined;
  readonly clearable: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly ariaLabel: string;
  readonly focusedKey: string | null;
}

interface DateInputApi {
  readonly roving: RovingFocusBehavior<DateInputStoreState, DateSegmentSlotProps>;
  readonly getValue: () => string;
  readonly getDraft: () => DateSegmentDraft;
  readonly getValidation: () => DateSegmentValidation;
  readonly setValue: (
    next: string,
    details?: ChangeDispatchOptions<DateInputChangeReason>,
  ) => boolean;
  readonly stepSegment: (segment: DateSegmentKey, delta: 1 | -1) => boolean;
  readonly clear: (details?: ChangeDispatchOptions<DateInputChangeReason>) => boolean;
  readonly focusSegment: (segment?: DateSegmentKey) => string | null;
  readonly handleSegmentKeyDown: (segment: DateSegmentKey, event: KitKeyEvent) => void;
  readonly markFreshEntry: () => void;
}

export type DateInputController = ControllerHandle<DateInputApi>;

interface DateInputOptions extends PrimitiveBaseOptions {
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly min?: string | undefined;
  readonly max?: string | undefined;
  readonly clearable?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onValueChange?:
    | ((value: string, details: ChangeDetails<DateInputChangeReason>) => void)
    | undefined;
  readonly controller?: DateInputController | undefined;
}

interface DateInputRenderOptions extends Omit<DateInputOptions, 'id'> {
  readonly id: string;
  readonly focusedSegment?: DateSegmentKey | undefined;
  readonly showStatus?: boolean | undefined;
  readonly clearLabel?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly instance?: DateInputPrimitiveInstance | undefined;
}

const DATE_SEGMENT_KEYS = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'Backspace',
  'Delete',
] as const;

const DATE_SEGMENT_LABELS: Readonly<Record<DateSegmentKey, string>> = {
  year: 'Year',
  month: 'Month',
  day: 'Day',
};

const DATE_SEGMENT_PLACEHOLDERS: Readonly<Record<DateSegmentKey, string>> = {
  year: 'YYYY',
  month: 'MM',
  day: 'DD',
};

export const dateInputPrimitive = definePrimitive({
  name: 'date-input',
  options: {
    value: 'string',
    defaultValue: 'string',
    min: 'string',
    max: 'string',
    clearable: 'boolean',
    disabled: 'boolean',
    readOnly: 'boolean',
    ariaLabel: 'string',
    onValueChange: 'callback',
    controller: 'value',
  },
  state: (options: DateInputOptions): DateInputStoreState => {
    const initial = options.value ?? options.defaultValue ?? '';
    return {
      ...syncDateFlags(options),
      value: initial,
      draft: parseDateToSegments(initial),
      focusedKey: null,
    };
  },
  controlled: ['value'],
  sync: (options: DateInputOptions, prev: DateInputStoreState): Partial<DateInputStoreState> => ({
    ...syncDateFlags(options),
    ...(options.value !== undefined && options.value !== prev.value
      ? { value: options.value, draft: parseDateToSegments(options.value) }
      : {}),
  }),
  api: (context): DateInputApi => {
    const change = createChange(context);
    let freshEntry = true;
    const roving = createRovingFocus<DateInputOptions, DateInputStoreState, DateSegmentSlotProps>(
      context,
      {
        slot: 'segment',
        stateKey: 'focusedKey',
        tabStopMode: 'roving',
        orientation: () => 'horizontal',
        loop: () => false,
        disabled: () => context.store.get().disabled,
        onFocusMove: () => {
          freshEntry = true;
        },
      },
    );

    const commitDraft = (
      nextDraft: DateSegmentDraft,
      details: ChangeDispatchOptions<DateInputChangeReason>,
    ): boolean => {
      const prevValue = change.latest('value');
      const formatted = formatDateSegments(nextDraft);
      if (formatted === prevValue) {
        if (!(context.isControlled('value') || sameDraft(context.store.get().draft, nextDraft))) {
          context.store.set({ draft: nextDraft });
        }
        return false;
      }
      const changed = change('value', formatted, details);
      if (changed && !context.isControlled('value')) {
        context.store.set({ draft: nextDraft });
      }
      return changed;
    };

    const setValue = (
      next: string,
      details?: ChangeDispatchOptions<DateInputChangeReason>,
    ): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      const nextDraft = parseDateToSegments(next);
      const changed = change('value', next, details ?? { reason: 'imperative' });
      if (!context.isControlled('value') && (changed || next === '')) {
        context.store.set({ draft: nextDraft, value: next });
      }
      freshEntry = true;
      return changed;
    };

    const stepSegment = (segment: DateSegmentKey, delta: 1 | -1): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      freshEntry = true;
      return commitDraft(stepDateSegment(s.draft, segment, delta), {
        reason: 'step-key',
        source: 'keyboard',
      });
    };

    const clear = (details?: ChangeDispatchOptions<DateInputChangeReason>): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      freshEntry = true;
      return commitDraft(
        { year: '', month: '', day: '' },
        details ?? { reason: 'clear-press', source: 'pointer' },
      );
    };

    return {
      roving,
      getValue: () => change.latest('value'),
      getDraft: () => context.store.get().draft,
      getValidation: () => validationOfState(context.store.get()),
      setValue,
      stepSegment,
      clear,
      focusSegment: (segment?: DateSegmentKey) => {
        freshEntry = true;
        return roving.focus(segment);
      },
      markFreshEntry: () => {
        freshEntry = true;
      },
      handleSegmentKeyDown: (segment: DateSegmentKey, event: KitKeyEvent) => {
        const s = context.store.get();
        if (s.disabled) return;
        if (
          event.key === 'ArrowLeft' ||
          event.key === 'ArrowRight' ||
          event.key === 'Home' ||
          event.key === 'End'
        ) {
          roving.handleKeyDown(segment, event);
          return;
        }
        if (s.readOnly) return;
        if (event.key === 'ArrowUp') {
          event.stopPropagation();
          stepSegment(segment, 1);
          return;
        }
        if (event.key === 'ArrowDown') {
          event.stopPropagation();
          stepSegment(segment, -1);
          return;
        }
        if (event.key === 'Backspace' || event.key === 'Delete') {
          event.stopPropagation();
          freshEntry = true;
          commitDraft(
            { ...s.draft, [segment]: '' },
            { reason: 'input-change', source: 'keyboard' },
          );
          return;
        }
        const digit = event.keyChar ?? event.key;
        if (/^\d$/.test(digit)) {
          event.stopPropagation();
          const res = appendDateSegmentDigit(s.draft, segment, digit, freshEntry);
          freshEntry = res.advance;
          commitDraft(res.draft, { reason: 'input-change', source: 'keyboard' });
          if (res.advance) {
            const idx = DATE_SEGMENT_ORDER.indexOf(segment);
            const nextSeg = DATE_SEGMENT_ORDER[idx + 1];
            if (nextSeg !== undefined) {
              roving.focus(nextSeg);
            }
          }
        }
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, DateInputRootPartState>({
      role: 'group',
      state: projectRootState,
      attrs: (s) => {
        const v = validationOfState(s);
        return {
          'aria-label': s.ariaLabel,
          ...(v.valid ? {} : { 'aria-invalid': 'true', 'data-invalid': '' }),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(s.readOnly ? { 'data-readonly': '' } : {}),
          'data-value': s.value,
        };
      },
    }),
    field: slot<BaseSlotProps, DateInputRootPartState>({
      role: 'presentation',
      state: projectRootState,
    }),
    segment: slot<DateSegmentSlotProps, DateInputSegmentPartState>({
      role: 'spinbutton',
      focus: 'roving',
      props: { id: 'string' },
      keys: DATE_SEGMENT_KEYS,
      state: projectSegmentState,
      attrs: (s, { props, api }) => {
        const seg = props.id;
        const v = validationOfState(s);
        const isInvalid = v.invalidSegments.includes(seg);
        const bounds = segmentBounds(s.draft, seg);
        const raw = s.draft[seg];
        const parsed = raw.length > 0 ? Number.parseInt(raw, 10) : Number.NaN;
        const now = Number.isNaN(parsed) ? 0 : parsed;
        return {
          tabindex: String(api.roving.tabIndexFor(s, seg, s.disabled)),
          'aria-label': DATE_SEGMENT_LABELS[seg],
          'aria-valuemin': String(bounds.min),
          'aria-valuemax': String(bounds.max),
          'aria-valuenow': String(now),
          'aria-valuetext': raw.length > 0 ? raw : DATE_SEGMENT_PLACEHOLDERS[seg],
          ...(isInvalid ? { 'aria-invalid': 'true', 'data-invalid': '' } : {}),
          ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          'data-segment': seg,
        };
      },
      on: {
        keyDown: (event, { props, api }) => api.handleSegmentKeyDown(props.id, event),
        focus: ({ props, api }) => {
          api.markFreshEntry();
          api.roving.handleItemFocus(props.id);
        },
      },
    }),
    literal: slot<DateLiteralSlotProps, DateInputRootPartState>({
      role: 'presentation',
      props: { id: 'string' },
      state: projectRootState,
    }),
    clear: slot<BaseSlotProps, DateInputRootPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.clearable && !s.disabled && !s.readOnly && hasAnyDraft(s.draft),
      state: projectRootState,
      attrs: () => ({ 'aria-label': 'Clear date' }),
      press: ({ api }, event) => {
        api.clear({ reason: 'clear-press', source: event?.source ?? 'pointer' });
        api.roving.handleItemFocus('year');
      },
    }),
    status: slot<BaseSlotProps, DateInputRootPartState>({
      role: 'status',
      present: (s) => validationOfState(s).message !== null,
      state: projectRootState,
    }),
  }),
  agent: { actions: ['setValue', 'stepSegment', 'clear', 'focusSegment'] },
});

type DateInputPrimitiveInstance = ReturnType<typeof dateInputPrimitive.create>;

/** Creates an external imperative controller for a `date-input` instance. */
export function createDateInputController(): DateInputController {
  return createController<DateInputApi>();
}

/** Renders a `date-input` component into a GPUI `NativeElement` using the active skin. */
export function renderDateInput(
  context: KitRenderContext | undefined,
  options: DateInputRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    focusedSegment,
    showStatus,
    clearLabel,
    tooltip,
    tone,
    density,
    size,
    instance: explicitInstance,
    ...primOpts
  } = options;
  const instance = mountPrimitive(dateInputPrimitive, primOpts, env, explicitInstance);
  for (const seg of DATE_SEGMENT_ORDER) {
    instance.part('segment', { id: seg });
  }

  const s = instance.getState();
  const validation = validationOfState(s);
  const shared = { instance, context, tone, density, size };

  const fieldChildren: Array<NativeElement | null> = [];
  for (let i = 0; i < DATE_SEGMENT_ORDER.length; i += 1) {
    const seg = DATE_SEGMENT_ORDER[i];
    if (seg === undefined) continue;
    if (i > 0) {
      fieldChildren.push(
        renderPart({
          ...shared,
          part: instance.part('literal', { id: `sep-${i}` }),
          children: ['-'],
        }),
      );
    }
    const raw = s.draft[seg];
    const display = raw.length > 0 ? raw : DATE_SEGMENT_PLACEHOLDERS[seg];
    fieldChildren.push(
      renderPart({
        ...shared,
        part: instance.part('segment', { id: seg }),
        container: 'row',
        focused: focusedSegment === seg,
        children: [display],
      }),
    );
  }
  fieldChildren.push(
    renderPart({
      ...shared,
      part: instance.part('clear'),
      container: 'row',
      passKeysTo: {
        address: formatPartAddress(instance.id, 'segment', 'year'),
        isTextField: false,
      },
      notifyOnActivation: true,
      ...(clearLabel === undefined ? { sign: 'close' } : { children: [clearLabel] }),
    }),
  );

  const fieldEl = renderPart({
    ...shared,
    part: instance.part('field'),
    container: 'row',
    children: fieldChildren,
  });

  const statusEl =
    showStatus !== false
      ? renderPart({
          ...shared,
          part: instance.part('status'),
          children: validation.message !== null ? [validation.message] : [],
        })
      : null;

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'column',
    tooltip,
    children: [fieldEl, statusEl],
  });
  return rootEl ?? div().id(options.id);
}

function syncDateFlags(options: DateInputOptions) {
  return {
    min: options.min,
    max: options.max,
    clearable: options.clearable === true,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    ariaLabel: options.ariaLabel ?? 'Date',
  };
}

function hasAnyDraft(d: DateSegmentDraft): boolean {
  return d.year.length > 0 || d.month.length > 0 || d.day.length > 0;
}

function sameDraft(a: DateSegmentDraft, b: DateSegmentDraft): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

function validationOfState(s: DateInputStoreState): DateSegmentValidation {
  return validateDateSegments(s.draft, { min: s.min, max: s.max });
}

function segmentBounds(d: DateSegmentDraft, seg: DateSegmentKey): { min: number; max: number } {
  if (seg === 'year') return { min: 1, max: 9999 };
  if (seg === 'month') return { min: 1, max: 12 };
  const y = d.year.length === 4 ? Number.parseInt(d.year, 10) : 2026;
  const m = d.month.length > 0 ? Number.parseInt(d.month, 10) : 1;
  const max = m >= 1 && m <= 12 ? daysInCalendarMonth(Number.isNaN(y) ? 2026 : y, m) : 31;
  return { min: 1, max };
}

function projectRootState(s: DateInputStoreState): DateInputRootPartState {
  const v = validationOfState(s);
  return {
    valid: v.valid,
    invalid: !v.valid,
    disabled: s.disabled,
    readOnly: s.readOnly,
    hasValue: hasAnyDraft(s.draft),
  };
}

function projectSegmentState(
  s: DateInputStoreState,
  ctx: { readonly props: DateSegmentSlotProps },
): DateInputSegmentPartState {
  const seg = ctx.props.id;
  return {
    segment: seg,
    invalid: validationOfState(s).invalidSegments.includes(seg),
    focused: s.focusedKey === seg,
    disabled: s.disabled,
    readOnly: s.readOnly,
    empty: s.draft[seg].length === 0,
  };
}
