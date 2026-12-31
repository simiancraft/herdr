/**
 * Headless `time-input` primitive and GPUI adapter renderer.
 *
 * Composes `behaviors/date-time-segments.ts` with `createRovingFocus` across
 * `hour`, `minute`, optional `second`, and optional 12-hour `period` segments
 * alongside an explicit unit badge/caption and per-segment invalid feedback.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  appendTimeSegmentDigit,
  formatTimeSegments,
  parseTimeToSegments,
  resolveTimeSegmentOrder,
  stepTimeSegment,
  type TimeSegmentConfig,
  type TimeSegmentDraft,
  type TimeSegmentKey,
  type TimeSegmentValidation,
  validateTimeSegments,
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

export type TimeInputChangeReason = 'input-change' | 'step-key' | 'imperative';

interface TimeSegmentSlotProps extends BaseSlotProps {
  readonly id: TimeSegmentKey;
}

interface TimeLiteralSlotProps extends BaseSlotProps {
  readonly id: string;
}

interface TimeInputRootPartState {
  readonly valid: boolean;
  readonly invalid: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly hourCycle: 12 | 24;
  readonly includeSeconds: boolean;
}

interface TimeInputSegmentPartState {
  readonly segment: TimeSegmentKey;
  readonly invalid: boolean;
  readonly focused: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
}

interface TimeInputStoreState {
  readonly value: string;
  readonly draft: TimeSegmentDraft;
  readonly hourCycle: 12 | 24;
  readonly includeSeconds: boolean;
  readonly unitLabel: string;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly ariaLabel: string;
  readonly focusedKey: string | null;
}

interface TimeInputApi {
  readonly roving: RovingFocusBehavior<TimeInputStoreState, TimeSegmentSlotProps>;
  readonly getValue: () => string;
  readonly getDraft: () => TimeSegmentDraft;
  readonly getValidation: () => TimeSegmentValidation;
  readonly setValue: (
    next: string,
    details?: ChangeDispatchOptions<TimeInputChangeReason>,
  ) => boolean;
  readonly stepSegment: (segment: TimeSegmentKey, delta: 1 | -1) => boolean;
  readonly focusSegment: (segment?: TimeSegmentKey) => string | null;
  readonly handleSegmentKeyDown: (segment: TimeSegmentKey, event: KitKeyEvent) => void;
  readonly markFreshEntry: () => void;
}

export type TimeInputController = ControllerHandle<TimeInputApi>;

interface TimeInputOptions extends PrimitiveBaseOptions {
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly hourCycle?: 12 | 24 | undefined;
  readonly includeSeconds?: boolean | undefined;
  readonly unitLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onValueChange?:
    | ((value: string, details: ChangeDetails<TimeInputChangeReason>) => void)
    | undefined;
  readonly controller?: TimeInputController | undefined;
}

interface TimeInputRenderOptions extends Omit<TimeInputOptions, 'id'> {
  readonly id: string;
  readonly focusedSegment?: TimeSegmentKey | undefined;
  readonly showError?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly instance?: TimeInputPrimitiveInstance | undefined;
}

const TIME_SEGMENT_KEYS = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'Space',
  'Backspace',
  'Delete',
] as const;

const TIME_SEGMENT_LABELS: Readonly<Record<TimeSegmentKey, string>> = {
  hour: 'Hour',
  minute: 'Minute',
  second: 'Second',
  period: 'AM/PM period',
};

const TIME_SEGMENT_PLACEHOLDERS: Readonly<Record<TimeSegmentKey, string>> = {
  hour: 'HH',
  minute: 'MM',
  second: 'SS',
  period: 'AM',
};

export const timeInputPrimitive = definePrimitive({
  name: 'time-input',
  options: {
    value: 'string',
    defaultValue: 'string',
    hourCycle: 'number',
    includeSeconds: 'boolean',
    unitLabel: 'string',
    disabled: 'boolean',
    readOnly: 'boolean',
    ariaLabel: 'string',
    onValueChange: 'callback',
    controller: 'value',
  },
  state: (options: TimeInputOptions): TimeInputStoreState => {
    const flags = syncTimeFlags(options);
    const initial = options.value ?? options.defaultValue ?? '';
    return {
      ...flags,
      value: initial,
      draft: parseTimeToSegments(initial, {
        hourCycle: flags.hourCycle,
        includeSeconds: flags.includeSeconds,
      }),
      focusedKey: null,
    };
  },
  controlled: ['value'],
  sync: (options: TimeInputOptions, prev: TimeInputStoreState): Partial<TimeInputStoreState> => {
    const flags = syncTimeFlags(options);
    return {
      ...flags,
      ...(options.value !== undefined && options.value !== prev.value
        ? {
            value: options.value,
            draft: parseTimeToSegments(options.value, {
              hourCycle: flags.hourCycle,
              includeSeconds: flags.includeSeconds,
            }),
          }
        : {}),
    };
  },
  api: (context): TimeInputApi => {
    const change = createChange(context);
    let freshEntry = true;
    const roving = createRovingFocus<TimeInputOptions, TimeInputStoreState, TimeSegmentSlotProps>(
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
      nextDraft: TimeSegmentDraft,
      details: ChangeDispatchOptions<TimeInputChangeReason>,
    ): boolean => {
      const s = context.store.get();
      const prevValue = change.latest('value');
      const formatted = formatTimeSegments(nextDraft, configOfState(s));
      if (formatted === prevValue) {
        if (!(context.isControlled('value') || sameTimeDraft(s.draft, nextDraft))) {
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
      details?: ChangeDispatchOptions<TimeInputChangeReason>,
    ): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      const nextDraft = parseTimeToSegments(next, configOfState(s));
      const changed = change('value', next, details ?? { reason: 'imperative' });
      if (!context.isControlled('value') && (changed || next === '')) {
        context.store.set({ draft: nextDraft, value: next });
      }
      freshEntry = true;
      return changed;
    };

    const stepSegment = (segment: TimeSegmentKey, delta: 1 | -1): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      freshEntry = true;
      return commitDraft(stepTimeSegment(s.draft, segment, delta, configOfState(s)), {
        reason: 'step-key',
        source: 'keyboard',
      });
    };

    return {
      roving,
      getValue: () => change.latest('value'),
      getDraft: () => context.store.get().draft,
      getValidation: () => validationOfState(context.store.get()),
      setValue,
      stepSegment,
      focusSegment: (segment?: TimeSegmentKey) => {
        freshEntry = true;
        return roving.focus(segment);
      },
      markFreshEntry: () => {
        freshEntry = true;
      },
      handleSegmentKeyDown: (segment: TimeSegmentKey, event: KitKeyEvent) => {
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
        if (segment === 'period') {
          const ch = (event.keyChar ?? event.key).toLowerCase();
          if (event.key === 'Space') {
            event.stopPropagation();
            stepSegment('period', 1);
          } else if (ch === 'a') {
            event.stopPropagation();
            commitDraft(
              { ...s.draft, period: 'AM' },
              { reason: 'input-change', source: 'keyboard' },
            );
          } else if (ch === 'p') {
            event.stopPropagation();
            commitDraft(
              { ...s.draft, period: 'PM' },
              { reason: 'input-change', source: 'keyboard' },
            );
          }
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
          const cfg = configOfState(s);
          const res = appendTimeSegmentDigit(s.draft, segment, digit, freshEntry, cfg);
          freshEntry = res.advance;
          commitDraft(res.draft, { reason: 'input-change', source: 'keyboard' });
          if (res.advance) {
            const order = resolveTimeSegmentOrder(cfg);
            const nextSeg = order[order.indexOf(segment) + 1];
            if (nextSeg !== undefined) {
              roving.focus(nextSeg);
            }
          }
        }
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, TimeInputRootPartState>({
      role: 'group',
      state: projectRootState,
      attrs: (s) => {
        const v = validationOfState(s);
        return {
          'aria-label': s.ariaLabel,
          ...(v.valid ? {} : { 'aria-invalid': 'true', 'data-invalid': '' }),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(s.readOnly ? { 'data-readonly': '' } : {}),
          'data-hour-cycle': String(s.hourCycle),
          'data-value': s.value,
        };
      },
    }),
    field: slot<BaseSlotProps, TimeInputRootPartState>({
      role: 'presentation',
      state: projectRootState,
    }),
    segment: slot<TimeSegmentSlotProps, TimeInputSegmentPartState>({
      role: 'spinbutton',
      focus: 'roving',
      props: { id: 'string' },
      keys: TIME_SEGMENT_KEYS,
      state: projectSegmentState,
      attrs: (s, { props, api }) => {
        const seg = props.id;
        const isInvalid = validationOfState(s).invalidSegments.includes(seg);
        const isPeriod = seg === 'period';
        const raw = isPeriod ? s.draft.period : s.draft[seg];
        const bounds = timeSegmentBounds(seg, s.hourCycle);
        const now = isPeriod
          ? s.draft.period === 'PM'
            ? 1
            : 0
          : raw.length > 0
            ? Number.parseInt(raw, 10) || 0
            : 0;
        return {
          tabindex: String(api.roving.tabIndexFor(s, seg, s.disabled)),
          'aria-label': TIME_SEGMENT_LABELS[seg],
          'aria-valuemin': String(bounds.min),
          'aria-valuemax': String(bounds.max),
          'aria-valuenow': String(now),
          'aria-valuetext': raw.length > 0 ? raw : TIME_SEGMENT_PLACEHOLDERS[seg],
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
    literal: slot<TimeLiteralSlotProps, TimeInputRootPartState>({
      role: 'presentation',
      props: { id: 'string' },
      state: projectRootState,
    }),
    unit: slot<BaseSlotProps, TimeInputRootPartState>({
      present: (s) => s.unitLabel.length > 0,
      state: projectRootState,
    }),
    error: slot<BaseSlotProps, TimeInputRootPartState>({
      role: 'status',
      present: (s) => validationOfState(s).message !== null,
      state: projectRootState,
    }),
  }),
  agent: { actions: ['setValue', 'stepSegment', 'focusSegment'] },
});

type TimeInputPrimitiveInstance = ReturnType<typeof timeInputPrimitive.create>;

/** Creates an external imperative controller for a `time-input` instance. */
export function createTimeInputController(): TimeInputController {
  return createController<TimeInputApi>();
}

/** Renders a `time-input` component into a GPUI `NativeElement` using the active skin. */
export function renderTimeInput(
  context: KitRenderContext | undefined,
  options: TimeInputRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    focusedSegment,
    showError,
    tooltip,
    tone,
    density,
    size,
    instance: explicitInstance,
    ...primOpts
  } = options;
  const instance = mountPrimitive(timeInputPrimitive, primOpts, env, explicitInstance);
  const s = instance.getState();
  const order = resolveTimeSegmentOrder(configOfState(s));
  for (const seg of order) {
    instance.part('segment', { id: seg });
  }

  const validation = validationOfState(s);
  const shared = { instance, context, tone, density, size };
  const fieldChildren: Array<NativeElement | null> = [];

  for (let i = 0; i < order.length; i += 1) {
    const seg = order[i];
    if (seg === undefined) continue;
    if (i > 0 && seg !== 'period') {
      fieldChildren.push(
        renderPart({
          ...shared,
          part: instance.part('literal', { id: `colon-${i}` }),
          children: [':'],
        }),
      );
    }
    const raw = seg === 'period' ? s.draft.period : s.draft[seg];
    const display = raw.length > 0 ? raw : TIME_SEGMENT_PLACEHOLDERS[seg];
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
      part: instance.part('unit'),
      container: 'row',
      children: s.unitLabel.length > 0 ? [s.unitLabel] : [],
    }),
  );

  const fieldEl = renderPart({
    ...shared,
    part: instance.part('field'),
    container: 'row',
    children: fieldChildren,
  });

  const errorEl =
    showError !== false
      ? renderPart({
          ...shared,
          part: instance.part('error'),
          children: validation.message !== null ? [validation.message] : [],
        })
      : null;

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'column',
    tooltip,
    children: [fieldEl, errorEl],
  });
  return rootEl ?? div().id(options.id);
}

function syncTimeFlags(options: TimeInputOptions) {
  const hourCycle: 12 | 24 = options.hourCycle === 12 ? 12 : 24;
  return {
    hourCycle,
    includeSeconds: options.includeSeconds === true,
    unitLabel: options.unitLabel ?? (hourCycle === 24 ? '24h' : '12h'),
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    ariaLabel: options.ariaLabel ?? 'Time',
  };
}

function configOfState(s: TimeInputStoreState): TimeSegmentConfig {
  return { hourCycle: s.hourCycle, includeSeconds: s.includeSeconds };
}

function validationOfState(s: TimeInputStoreState): TimeSegmentValidation {
  return validateTimeSegments(s.draft, configOfState(s));
}

function sameTimeDraft(a: TimeSegmentDraft, b: TimeSegmentDraft): boolean {
  return (
    a.hour === b.hour && a.minute === b.minute && a.second === b.second && a.period === b.period
  );
}

function timeSegmentBounds(seg: TimeSegmentKey, hourCycle: 12 | 24): { min: number; max: number } {
  if (seg === 'period') return { min: 0, max: 1 };
  if (seg === 'hour') return hourCycle === 12 ? { min: 1, max: 12 } : { min: 0, max: 23 };
  return { min: 0, max: 59 };
}

function projectRootState(s: TimeInputStoreState): TimeInputRootPartState {
  const v = validationOfState(s);
  return {
    valid: v.valid,
    invalid: !v.valid,
    disabled: s.disabled,
    readOnly: s.readOnly,
    hourCycle: s.hourCycle,
    includeSeconds: s.includeSeconds,
  };
}

function projectSegmentState(
  s: TimeInputStoreState,
  ctx: { readonly props: TimeSegmentSlotProps },
): TimeInputSegmentPartState {
  const seg = ctx.props.id;
  return {
    segment: seg,
    invalid: validationOfState(s).invalidSegments.includes(seg),
    focused: s.focusedKey === seg,
    disabled: s.disabled,
    readOnly: s.readOnly,
  };
}
