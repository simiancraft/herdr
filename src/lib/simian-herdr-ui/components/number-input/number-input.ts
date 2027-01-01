/**
 * Headless `number-input` primitive and GPUI adapter renderer.
 *
 * Edits a nullable numeric value with units, finite bounds, decimal precision,
 * keyboard stepping (ArrowUp, ArrowDown, PageUp, PageDown, Home, and End),
 * optional decrement and increment controls, hosted text-editor draft parsing,
 * and cancelable `ChangeDetails`.
 */

import type { InputState } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import type { KitSign } from '../../adapter/sign.ts';
import { isHostedEditorFocused, renderHostedInputEditor } from '../../adapter/text-host.ts';
import {
  clampNumericValue,
  formatNumericValue,
  type NumericBounds,
  parseNumericDraft,
  stepNumericValue,
} from '../../behaviors/text-entry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
  sameStateValue,
} from '../../store.ts';

type NumberChangeReason =
  | 'step-key'
  | 'increment-press'
  | 'decrement-press'
  | 'input-change'
  | 'input-commit'
  | 'reset'
  | 'imperative';
type NumberDispatch = ChangeDispatchOptions<NumberChangeReason>;

interface NumberInputApi {
  readonly getValue: () => number | null;
  readonly getDraft: () => string;
  readonly isInvalid: () => boolean;
  readonly setValue: (next: number | null, details?: NumberDispatch) => boolean;
  readonly setDraft: (raw: string, source?: ChangeSource) => boolean;
  readonly commitDraft: () => boolean;
  readonly stepBy: (deltaSteps: number, details?: NumberDispatch) => boolean;
  readonly increment: (details?: NumberDispatch) => boolean;
  readonly decrement: (details?: NumberDispatch) => boolean;
  readonly setToMin: (details?: NumberDispatch) => boolean;
  readonly setToMax: (details?: NumberDispatch) => boolean;
  readonly setFocused: (focused: boolean) => void;
  readonly reset: () => boolean;
}

interface NumberInputOptions extends PrimitiveBaseOptions {
  readonly value?: number | null | undefined;
  readonly defaultValue?: number | null | undefined;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly step?: number | undefined;
  readonly precision?: number | undefined;
  readonly unit?: string | undefined;
  readonly placeholder?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly showControls?: boolean | undefined;
  readonly allowEmpty?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly invalid?: boolean | undefined;
  readonly message?: string | undefined;
  readonly onValueChange?:
    | ((next: number | null, details: ChangeDetails<NumberChangeReason>) => void)
    | undefined;
  readonly onSubmit?: ((value: number | null) => void) | undefined;
  readonly controller?: ControllerHandle<NumberInputApi> | undefined;
}

interface NumberInputPartState {
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly invalid: boolean;
  readonly focused: boolean;
}

interface NumberInputStoreState extends NumberInputPartState {
  readonly value: number | null;
  readonly initialValue: number | null;
  readonly draft: string;
  readonly draftInvalid: boolean;
  readonly min: number | null;
  readonly max: number | null;
  readonly step: number;
  readonly precision: number | undefined;
  readonly unit: string;
  readonly placeholder: string;
  readonly ariaLabel: string | undefined;
  readonly showControls: boolean;
  readonly allowEmpty: boolean;
  readonly required: boolean;
  readonly message: string;
}

interface NumberInputRenderOptions extends Omit<NumberInputOptions, 'id' | 'strict'> {
  readonly id: string;
  readonly inputState?: InputState | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly instance?: ReturnType<typeof numberInputPrimitive.create> | undefined;
}

const SPIN_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', 'Enter'] as const;

export const numberInputPrimitive = definePrimitive({
  name: 'number-input',
  options: {
    value: 'value',
    defaultValue: 'value',
    min: 'number',
    max: 'number',
    step: 'number',
    precision: 'number',
    unit: 'string',
    placeholder: 'string',
    ariaLabel: 'string',
    showControls: 'boolean',
    allowEmpty: 'boolean',
    disabled: 'boolean',
    readOnly: 'boolean',
    required: 'boolean',
    invalid: 'boolean',
    message: 'string',
    onValueChange: 'callback',
    onSubmit: 'callback',
    controller: 'value',
  },
  state: (options: NumberInputOptions): NumberInputStoreState => {
    const cfg = buildConfig(options);
    const defNum = finiteOrNull(options.defaultValue);
    const initialValue = defNum !== null ? clampNumericValue(defNum, toBounds(cfg)) : null;
    const value = options.value !== undefined ? finiteOrNull(options.value) : initialValue;
    return {
      ...cfg,
      value,
      initialValue,
      draft: formatNumericValue(value, cfg.precision),
      draftInvalid: false,
      focused: false,
    };
  },
  controlled: ['value'],
  sync: (options: NumberInputOptions, prev: NumberInputStoreState) => {
    const cfg = buildConfig(options);
    const next = options.value !== undefined ? finiteOrNull(options.value) : prev.value;
    const changed = options.value !== undefined && !sameStateValue(next, prev.value);
    return {
      ...cfg,
      ...(options.value !== undefined ? { value: next } : {}),
      ...(changed ? { draft: formatNumericValue(next, cfg.precision), draftInvalid: false } : {}),
      ...(cfg.disabled ? { focused: false } : {}),
    };
  },
  api: (context): NumberInputApi => {
    const change = createChange(context);
    const commit = (
      next: number | null,
      details?: NumberDispatch,
      fallback: NumberChangeReason = 'imperative',
    ): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      const prev = change.latest('value');
      if (sameStateValue(prev, next)) {
        const fmt = formatNumericValue(prev, s.precision);
        if (s.draftInvalid || s.draft !== fmt) {
          context.store.set({ draft: fmt, draftInvalid: false });
        }
        return false;
      }
      const ok = change('value', next, {
        reason: details?.reason ?? fallback,
        source: details?.source,
      });
      if (ok) {
        context.store.set({ draft: formatNumericValue(next, s.precision), draftInvalid: false });
      }
      return ok;
    };
    const stepBy = (delta: number, details?: NumberDispatch): boolean => {
      const s = context.store.get();
      return s.disabled || s.readOnly
        ? false
        : commit(stepNumericValue(change.latest('value'), delta, toBounds(s)), details, 'step-key');
    };
    const applyDraft = (raw: string, submitNow: boolean, source: ChangeSource): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      const parsed = parseNumericDraft(raw);
      if (parsed.kind === 'invalid' || (parsed.kind === 'empty' && !s.allowEmpty)) {
        context.store.set(submitNow ? { draftInvalid: true } : { draft: raw, draftInvalid: true });
        return false;
      }
      const next = parsed.kind === 'empty' ? null : clampNumericValue(parsed.value, toBounds(s));
      if (submitNow) {
        commit(next, { reason: 'input-commit', source });
        context.options().onSubmit?.(change.latest('value'));
        return true;
      }
      const prev = change.latest('value');
      if (sameStateValue(prev, next)) {
        context.store.set({ draft: raw, draftInvalid: false });
        return false;
      }
      const ok = change('value', next, { reason: 'input-change', source });
      context.store.set({
        draft: ok ? raw : formatNumericValue(prev, s.precision),
        draftInvalid: false,
      });
      return ok;
    };

    return {
      getValue: () => change.latest('value'),
      getDraft: () => context.store.get().draft,
      isInvalid: () => context.store.get().invalid || context.store.get().draftInvalid,
      setValue: (next, d) => {
        const s = context.store.get();
        if (next === null) return s.allowEmpty ? commit(null, d) : false;
        return Number.isFinite(next) ? commit(clampNumericValue(next, toBounds(s)), d) : false;
      },
      setDraft: (raw, src = 'keyboard') => applyDraft(raw, false, src),
      commitDraft: () => applyDraft(context.store.get().draft, true, 'keyboard'),
      stepBy,
      increment: (d) =>
        stepBy(1, { reason: d?.reason ?? 'increment-press', source: d?.source ?? 'pointer' }),
      decrement: (d) =>
        stepBy(-1, { reason: d?.reason ?? 'decrement-press', source: d?.source ?? 'pointer' }),
      setToMin: (d) => {
        const min = context.store.get().min;
        return min === null ? false : commit(min, d, 'step-key');
      },
      setToMax: (d) => {
        const max = context.store.get().max;
        return max === null ? false : commit(max, d, 'step-key');
      },
      setFocused: (focused) => {
        if (!(context.store.get().disabled && focused)) context.store.set({ focused });
      },
      reset: () =>
        context.isControlled('value')
          ? false
          : commit(context.store.get().initialValue, { reason: 'reset', source: 'programmatic' }),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, NumberInputPartState>({ state: partState, attrs: dataFlags }),
    field: slot<BaseSlotProps, NumberInputPartState>({ state: partState, attrs: dataFlags }),
    spinbutton: slot<BaseSlotProps, NumberInputPartState>({
      role: 'spinbutton',
      focus: 'tab-stop',
      keys: SPIN_KEYS,
      state: (s) => ({ ...partState(s), focused: s.focused }),
      attrs: (s, { id }) => {
        const label = s.ariaLabel ?? (s.unit.length > 0 ? `Numeric value (${s.unit})` : undefined);
        return {
          'aria-valuenow': s.value !== null ? String(s.value) : '0',
          'aria-valuetext': formatValueText(s),
          ...(s.min !== null ? { 'aria-valuemin': String(s.min) } : {}),
          ...(s.max !== null ? { 'aria-valuemax': String(s.max) } : {}),
          ...(label !== undefined ? { 'aria-label': label } : {}),
          ...(s.disabled ? { 'aria-disabled': 'true' } : {}),
          ...(s.readOnly ? { 'aria-readonly': 'true' } : {}),
          ...(s.required ? { 'aria-required': 'true', 'data-required': '' } : {}),
          ...(s.invalid || s.draftInvalid ? { 'aria-invalid': 'true' } : {}),
          ...(resolveMessage(s).length > 0 ? { 'aria-describedby': `${id}-message` } : {}),
          ...dataFlags(s),
        };
      },
      on: {
        keyDown: (ev, { state, api }) => handleSpinKeyDown(ev, state, api),
        focus: ({ api }) => api.setFocused(true),
        blur: ({ api }) => {
          api.setFocused(false);
          api.commitDraft();
        },
      },
    }),
    unit: slot<BaseSlotProps, NumberInputPartState>({
      present: (s) => s.unit.length > 0,
      state: partState,
    }),
    controls: slot<BaseSlotProps, NumberInputPartState>({
      present: (s) => s.showControls,
      state: partState,
    }),
    decrement: slot<BaseSlotProps, NumberInputPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.showControls,
      state: (s) => ({ ...partState(s), disabled: stepDisabled(s, -1) }),
      attrs: (s) => ({
        'aria-label': s.ariaLabel ? `Decrease ${s.ariaLabel}` : 'Decrease value',
        ...(stepDisabled(s, -1) ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api }, ev) => {
        api.decrement({ reason: 'decrement-press', source: ev?.source ?? 'pointer' });
      },
    }),
    increment: slot<BaseSlotProps, NumberInputPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.showControls,
      state: (s) => ({ ...partState(s), disabled: stepDisabled(s, 1) }),
      attrs: (s) => ({
        'aria-label': s.ariaLabel ? `Increase ${s.ariaLabel}` : 'Increase value',
        ...(stepDisabled(s, 1) ? { 'data-disabled': '' } : {}),
      }),
      press: ({ api }, ev) => {
        api.increment({ reason: 'increment-press', source: ev?.source ?? 'pointer' });
      },
    }),
    message: slot<BaseSlotProps, NumberInputPartState>({
      present: (s) => resolveMessage(s).length > 0,
      state: partState,
      attrs: (s, { id }) => ({
        id: `${id}-message`,
        'aria-live': 'polite',
        ...(s.invalid || s.draftInvalid ? { 'data-invalid': '' } : {}),
      }),
    }),
  }),
  agent: {
    actions: ['setValue', 'stepBy', 'increment', 'decrement', 'setToMin', 'setToMax', 'reset'],
  },
});

/** Creates an external imperative controller for a `number-input` instance. */
export function createNumberInputController(): ControllerHandle<NumberInputApi> {
  return createController<NumberInputApi>();
}

/** Renders a `number-input` component into a GPUI `NativeElement` using the active skin. */
export function renderNumberInput(
  context: KitRenderContext | undefined,
  options: NumberInputRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { inputState, focused, tooltip, tone, density, instance: explicit, ...primOpts } = options;
  const instance = mountPrimitive(numberInputPrimitive, primOpts, env, explicit);
  const s = instance.getState();
  const shared = { instance, context, tone, density };
  const spinAddr = formatPartAddress(instance.id, 'spinbutton', '');
  const isSpinFocused = isHostedEditorFocused(env.host, spinAddr, s.disabled, s.focused, focused);

  const editorEl = renderHostedInputEditor({
    id: `${options.id}-editor`,
    address: spinAddr,
    host: env.host,
    inputState,
    tokens: env.tokens,
    value: s.draft,
    placeholder: s.placeholder,
    disabled: s.disabled,
    readOnly: s.readOnly,
    focused: isSpinFocused,
    step: s.step,
    min: s.min,
    max: s.max,
    onValueChange: (raw) => instance.api.setDraft(raw, 'keyboard'),
    onSubmit: () => instance.api.commitDraft(),
    onFocusChange: (next) => {
      instance.api.setFocused(next);
      if (!next) instance.api.commitDraft();
    },
  });

  const row = (
    slot: 'field' | 'spinbutton' | 'unit' | 'controls' | 'decrement' | 'increment',
    children: readonly (NativeElement | string | null)[],
    extra?: {
      focused?: boolean | undefined;
      tooltip?: string | undefined;
      sign?: KitSign | undefined;
    },
  ) => renderPart({ ...shared, part: instance.part(slot), container: 'row', ...extra, children });

  const fieldEl = row('field', [
    row('spinbutton', [editorEl], { focused: isSpinFocused, tooltip }),
    row('unit', [s.unit]),
    row('controls', [
      row('decrement', [], { sign: 'minus' }),
      row('increment', [], { sign: 'plus' }),
    ]),
  ]);
  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'column',
    children: [
      fieldEl,
      renderPart({ ...shared, part: instance.part('message'), children: [resolveMessage(s)] }),
    ],
  });
  return rootEl ?? div().id(options.id);
}

function handleSpinKeyDown(ev: KitKeyEvent, state: NumberInputStoreState, api: NumberInputApi) {
  const details = { reason: 'step-key' as const, source: 'keyboard' as const };
  const mult = ev.modifiers.shift ? 10 : 1;
  const delta =
    ev.key === 'ArrowUp'
      ? mult
      : ev.key === 'ArrowDown'
        ? -mult
        : ev.key === 'PageUp'
          ? 10
          : ev.key === 'PageDown'
            ? -10
            : 0;
  if (delta !== 0) {
    ev.stopPropagation();
    api.stepBy(delta, details);
  } else if (ev.key === 'Home' && state.min !== null) {
    ev.stopPropagation();
    api.setToMin(details);
  } else if (ev.key === 'End' && state.max !== null) {
    ev.stopPropagation();
    api.setToMax(details);
  } else if (ev.key === 'Enter') {
    ev.stopPropagation();
    api.commitDraft();
  }
}

function finiteOrNull(v: number | null | undefined): number | null {
  return v !== undefined && v !== null && Number.isFinite(v) ? v : null;
}

function buildConfig(options: NumberInputOptions) {
  const a = finiteOrNull(options.min);
  const b = finiteOrNull(options.max);
  const [min, max] = a !== null && b !== null && a > b ? [b, a] : [a, b];
  const p = finiteOrNull(options.precision);
  const step = finiteOrNull(options.step);
  return {
    min,
    max,
    step: step !== null && step > 0 ? step : 1,
    precision: p !== null && p >= 0 ? Math.min(8, Math.trunc(p)) : undefined,
    unit: (options.unit ?? '').trim(),
    placeholder: options.placeholder ?? '',
    ariaLabel: options.ariaLabel,
    showControls: options.showControls !== false,
    allowEmpty: options.allowEmpty === true,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    required: options.required === true,
    invalid: options.invalid === true,
    message: options.message ?? '',
  };
}

function toBounds(
  s: Pick<NumberInputStoreState, 'min' | 'max' | 'step' | 'precision'>,
): NumericBounds {
  return {
    ...(s.min !== null ? { min: s.min } : {}),
    ...(s.max !== null ? { max: s.max } : {}),
    step: s.step,
    precision: s.precision,
  };
}

function stepDisabled(s: NumberInputStoreState, dir: -1 | 1): boolean {
  if (s.disabled || s.readOnly) return true;
  return dir === -1
    ? s.min !== null && s.value !== null && s.value <= s.min
    : s.max !== null && s.value !== null && s.value >= s.max;
}

function resolveMessage(s: NumberInputStoreState): string {
  if (s.message.length > 0) return s.message;
  if (!s.draftInvalid) return '';
  return s.draft.trim().length === 0 ? 'Value is required' : 'Enter a valid number';
}

function formatValueText(s: NumberInputStoreState): string {
  if (s.value === null) return 'Empty';
  const text = formatNumericValue(s.value, s.precision);
  return s.unit.length === 0 ? text : s.unit === '%' ? `${text}%` : `${text} ${s.unit}`;
}

function dataFlags(s: NumberInputStoreState): Readonly<Record<string, string>> {
  return {
    ...(s.disabled ? { 'data-disabled': '' } : {}),
    ...(s.readOnly ? { 'data-readonly': '' } : {}),
    ...(s.invalid || s.draftInvalid ? { 'data-invalid': '' } : {}),
  };
}

function partState(s: NumberInputStoreState): NumberInputPartState {
  return {
    disabled: s.disabled,
    readOnly: s.readOnly,
    invalid: s.invalid || s.draftInvalid,
    focused: false,
  };
}
