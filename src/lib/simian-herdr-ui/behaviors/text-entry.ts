/**
 * Pure headless text-entry and numeric-stepping behaviors.
 *
 * Zero host imports (`gpui-kit`, `gpui-base`, `herdr`). Manages controlled and
 * uncontrolled text values, clamped UTF-16 selection ranges, cancelable change
 * reasons, headless keystroke editing (`Backspace`, `Delete`, printable `keyChar`,
 * `ArrowLeft`, `ArrowRight`, `Home`, `End`, `Escape`, and `Enter` submit), and
 * bounded numeric stepping (`min`, `max`, `step`, `precision`).
 */

import type { KitKeyEvent, PrimitiveContext } from '../define-primitive.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  createChange,
} from '../store.ts';

export type TextEntryChangeReason =
  'input' | 'clear' | 'delete' | 'paste' | 'step' | 'reset' | 'imperative';

export interface TextEntryOptions {
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly placeholder?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly invalid?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly maxLength?: number | undefined;
  readonly defaultSelection?: readonly [number, number] | undefined;
  readonly onValueChange?:
    | ((value: string, details: ChangeDetails<TextEntryChangeReason>) => void)
    | undefined;
  readonly onSubmit?: ((value: string) => void) | undefined;
}

export interface TextEntryStateSlice {
  readonly value: string;
  readonly initialValue: string;
  readonly placeholder: string;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly pending: boolean;
  readonly maxLength: number | null;
  readonly selectionStart: number;
  readonly selectionEnd: number;
  /** Monotonic counter incremented only when the kit explicitly requests a selection change. */
  readonly selectionRequestId: number;
  readonly focused: boolean;
}

export interface TextEntryConfig {
  readonly multiline?: boolean | undefined;
  readonly clearOnEscape?: boolean | undefined;
}

export interface TextEntryBehavior {
  readonly getValue: () => string;
  readonly getSelection: () => readonly [number, number];
  readonly isUnavailable: () => boolean;
  readonly setValue: (
    next: string,
    details?: ChangeDispatchOptions<TextEntryChangeReason>,
  ) => boolean;
  readonly setSelection: (start: number, end?: number) => readonly [number, number];
  /** Mirrors the native editor's caret/selection into store state without requesting a native mutation. */
  readonly syncNativeSelection: (start: number, end?: number) => readonly [number, number];
  readonly selectAll: () => readonly [number, number];
  readonly insertText: (text: string, source?: ChangeSource) => boolean;
  readonly clear: (source?: ChangeSource) => boolean;
  readonly reset: (source?: ChangeSource) => boolean;
  readonly submit: () => boolean;
  readonly setFocused: (focused: boolean) => void;
  readonly handleKeyDown: (event: KitKeyEvent) => boolean;
}

export interface NumericBounds {
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly step?: number | undefined;
  readonly precision?: number | undefined;
}

/**
 * Produces the initial `TextEntryStateSlice` from component options.
 */
export function initialTextEntryState(options: TextEntryOptions): TextEntryStateSlice {
  const initial = clipToMaxLength(options.defaultValue ?? '', options.maxLength);
  const current =
    options.value !== undefined ? clipToMaxLength(options.value, options.maxLength) : initial;
  const [selectionStart, selectionEnd] = clampTextSelection(
    current.length,
    options.defaultSelection ?? [current.length, current.length],
  );
  return {
    value: current,
    initialValue: initial,
    placeholder: options.placeholder ?? '',
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    required: options.required === true,
    invalid: options.invalid === true,
    pending: options.pending === true,
    maxLength: normalizeMaxLength(options.maxLength),
    selectionStart,
    selectionEnd,
    selectionRequestId: options.defaultSelection !== undefined ? 1 : 0,
    focused: false,
  };
}

/**
 * Produces the partial `TextEntryStateSlice` synced when options update.
 */
export function syncTextEntryState(
  options: TextEntryOptions,
  prev: TextEntryStateSlice,
): Partial<TextEntryStateSlice> {
  const nextMax = normalizeMaxLength(options.maxLength);
  const nextVal =
    options.value !== undefined ? clipToMaxLength(options.value, nextMax ?? undefined) : prev.value;
  const [selectionStart, selectionEnd] = clampTextSelection(nextVal.length, [
    prev.selectionStart,
    prev.selectionEnd,
  ]);
  return {
    ...(options.value !== undefined ? { value: nextVal } : {}),
    placeholder: options.placeholder ?? '',
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    required: options.required === true,
    invalid: options.invalid === true,
    pending: options.pending === true,
    maxLength: nextMax,
    selectionStart,
    selectionEnd,
  };
}

/**
 * Clamps a `[start, end]` UTF-16 selection pair to `[0, textLength]` in ascending order.
 */
export function clampTextSelection(
  textLength: number,
  range: readonly [number, number],
): readonly [number, number] {
  const safeLen = Math.max(0, textLength);
  const a = Math.max(0, Math.min(safeLen, Math.trunc(range[0])));
  const b = Math.max(0, Math.min(safeLen, Math.trunc(range[1])));
  return a <= b ? [a, b] : [b, a];
}

/**
 * Creates a reusable headless `TextEntryBehavior` bound to a primitive context.
 */
export function createTextEntry<
  Options extends TextEntryOptions,
  State extends TextEntryStateSlice,
>(
  context: Pick<PrimitiveContext<Options, State>, 'store' | 'options' | 'isControlled'> &
    Partial<Pick<PrimitiveContext<Options, State>, 'onOptions'>>,
  config?: TextEntryConfig,
): TextEntryBehavior {
  const change = createChange(context);
  const multiline = config?.multiline === true;
  const clearOnEscape = config?.clearOnEscape === true;

  const getValue = (): string => change.latest('value');
  const isUnavailable = (): boolean => {
    const s = context.store.get();
    return s.disabled || s.readOnly;
  };

  const setSelection = (start: number, end = start): readonly [number, number] => {
    const [s, e] = clampTextSelection(getValue().length, [start, end]);
    const nextRequestId = context.store.get().selectionRequestId + 1;
    context.store.set({
      selectionStart: s,
      selectionEnd: e,
      selectionRequestId: nextRequestId,
    } as unknown as Partial<State>);
    return [s, e];
  };

  const syncNativeSelection = (start: number, end = start): readonly [number, number] => {
    const [s, e] = clampTextSelection(getValue().length, [start, end]);
    context.store.set({ selectionStart: s, selectionEnd: e } as unknown as Partial<State>);
    return [s, e];
  };

  const setValue = (
    rawNext: string,
    details?: ChangeDispatchOptions<TextEntryChangeReason>,
  ): boolean => {
    if (isUnavailable()) return false;
    const maxLen = context.store.get().maxLength;
    const singleOrMulti = multiline ? rawNext : rawNext.replace(/[\r\n]+/g, ' ');
    const clipped = clipToMaxLength(singleOrMulti, maxLen ?? undefined);
    const reason = details?.reason ?? 'input';
    const committed = change('value', clipped as State['value'], {
      reason,
      source: details?.source,
    });
    if (committed) {
      const nextVal = change.latest('value');
      const [s, e] = clampTextSelection(nextVal.length, [nextVal.length, nextVal.length]);
      const requestNativeCaret =
        details?.source !== 'keyboard' || reason === 'reset' || reason === 'clear';
      context.store.set({
        selectionStart: s,
        selectionEnd: e,
        ...(requestNativeCaret
          ? { selectionRequestId: context.store.get().selectionRequestId + 1 }
          : {}),
      } as unknown as Partial<State>);
    }
    return committed;
  };

  const replaceSelection = (
    inserted: string,
    reason: TextEntryChangeReason,
    source: ChangeSource,
  ): boolean => {
    if (isUnavailable()) return false;
    const s = context.store.get();
    const cur = getValue();
    const [selStart, selEnd] = clampTextSelection(cur.length, [s.selectionStart, s.selectionEnd]);
    const rawNext = `${cur.slice(0, selStart)}${inserted}${cur.slice(selEnd)}`;
    const maxLen = s.maxLength;
    const filtered = multiline ? rawNext : rawNext.replace(/[\r\n]+/g, ' ');
    const clipped = clipToMaxLength(filtered, maxLen ?? undefined);
    const committed = change('value', clipped as State['value'], { reason, source });
    if (committed) {
      const caret = Math.min(change.latest('value').length, selStart + inserted.length);
      context.store.set({
        selectionStart: caret,
        selectionEnd: caret,
        ...(source !== 'keyboard'
          ? { selectionRequestId: context.store.get().selectionRequestId + 1 }
          : {}),
      } as unknown as Partial<State>);
    }
    return committed;
  };

  const clear = (source: ChangeSource = 'programmatic'): boolean => {
    if (isUnavailable() || getValue().length === 0) return false;
    return setValue('', { reason: 'clear', source });
  };

  const reset = (source: ChangeSource = 'programmatic'): boolean => {
    if (isUnavailable()) return false;
    return setValue(context.store.get().initialValue, { reason: 'reset', source });
  };

  const submit = (): boolean => {
    if (context.store.get().disabled) return false;
    context.options().onSubmit?.(getValue());
    return true;
  };

  const handleKeyDown = (event: KitKeyEvent): boolean => {
    const s = context.store.get();
    if (s.disabled) return false;
    const cur = getValue();
    const [selStart, selEnd] = clampTextSelection(cur.length, [s.selectionStart, s.selectionEnd]);

    if (event.key === 'ArrowLeft') {
      const pos =
        selEnd > selStart && !event.modifiers.shift ? selStart : Math.max(0, selStart - 1);
      setSelection(pos, event.modifiers.shift ? selEnd : pos);
      event.stopPropagation();
      return true;
    }
    if (event.key === 'ArrowRight') {
      const pos =
        selEnd > selStart && !event.modifiers.shift ? selEnd : Math.min(cur.length, selEnd + 1);
      setSelection(event.modifiers.shift ? selStart : pos, pos);
      event.stopPropagation();
      return true;
    }
    if (event.key === 'Home') {
      setSelection(0, event.modifiers.shift ? selEnd : 0);
      event.stopPropagation();
      return true;
    }
    if (event.key === 'End') {
      setSelection(event.modifiers.shift ? selStart : cur.length, cur.length);
      event.stopPropagation();
      return true;
    }
    if ((event.modifiers.control || event.modifiers.platform) && event.key.toLowerCase() === 'a') {
      setSelection(0, cur.length);
      event.stopPropagation();
      return true;
    }
    if (event.key === 'Escape' && clearOnEscape && !s.readOnly && cur.length > 0) {
      clear('keyboard');
      event.stopPropagation();
      return true;
    }
    if (event.key === 'Enter') {
      if (multiline && !(event.modifiers.control || event.modifiers.platform)) {
        if (s.readOnly) return false;
        replaceSelection('\n', 'input', 'keyboard');
        event.stopPropagation();
        return true;
      }
      submit();
      event.stopPropagation();
      return true;
    }
    if (s.readOnly) return false;

    if (event.key === 'Backspace') {
      if (selEnd > selStart) {
        replaceSelection('', 'delete', 'keyboard');
      } else if (selStart > 0) {
        context.store.set({
          selectionStart: selStart - 1,
          selectionEnd: selStart,
        } as unknown as Partial<State>);
        replaceSelection('', 'delete', 'keyboard');
      }
      event.stopPropagation();
      return true;
    }
    if (event.key === 'Delete') {
      if (selEnd > selStart) {
        replaceSelection('', 'delete', 'keyboard');
      } else if (selStart < cur.length) {
        context.store.set({
          selectionStart: selStart,
          selectionEnd: selStart + 1,
        } as unknown as Partial<State>);
        replaceSelection('', 'delete', 'keyboard');
      }
      event.stopPropagation();
      return true;
    }

    const printable = resolvePrintableChar(event);
    if (printable !== null) {
      replaceSelection(printable, 'input', 'keyboard');
      event.stopPropagation();
      return true;
    }
    return false;
  };

  return {
    getValue,
    getSelection: () => {
      const s = context.store.get();
      return clampTextSelection(getValue().length, [s.selectionStart, s.selectionEnd]);
    },
    isUnavailable,
    setValue,
    setSelection,
    syncNativeSelection,
    selectAll: () => setSelection(0, getValue().length),
    insertText: (text: string, source: ChangeSource = 'programmatic') =>
      replaceSelection(text, 'input', source),
    clear,
    reset,
    submit,
    setFocused: (focused: boolean) => {
      if (!(context.store.get().disabled && focused)) {
        context.store.set({ focused } as unknown as Partial<State>);
      }
    },
    handleKeyDown,
  };
}

/**
 * Clamps and rounds `value` to optional `min`, `max`, and decimal `precision`.
 */
export function clampNumericValue(value: number, bounds?: NumericBounds): number {
  let out = value;
  if (bounds?.min !== undefined && Number.isFinite(bounds.min)) {
    out = Math.max(bounds.min, out);
  }
  if (bounds?.max !== undefined && Number.isFinite(bounds.max)) {
    out = Math.min(bounds.max, out);
  }
  const decimals = resolvePrecision(bounds);
  const factor = 10 ** decimals;
  const rounded = Math.round(out * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Steps `current` by `deltaSteps * step` (anchoring from `min` or `0` when `current` is `null`)
 * and clamps to `bounds`.
 */
export function stepNumericValue(
  current: number | null,
  deltaSteps: number,
  bounds?: NumericBounds,
): number {
  const step =
    bounds?.step !== undefined && Number.isFinite(bounds.step) && bounds.step > 0 ? bounds.step : 1;
  const base =
    current !== null && Number.isFinite(current)
      ? current
      : bounds?.min !== undefined && Number.isFinite(bounds.min)
        ? bounds.min
        : 0;
  if (current === null) {
    return clampNumericValue(base, bounds);
  }
  return clampNumericValue(base + deltaSteps * step, bounds);
}

/**
 * Parses a raw numeric text draft into a finite `number`, `'empty'` when blank,
 * or `'invalid'` when malformed.
 */
export function parseNumericDraft(
  raw: string,
):
  | { readonly kind: 'empty' }
  | { readonly kind: 'valid'; readonly value: number }
  | { readonly kind: 'invalid' } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { kind: 'empty' };
  }
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) {
    return { kind: 'invalid' };
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? { kind: 'valid', value: parsed } : { kind: 'invalid' };
}

/**
 * Formats a nullable numeric value as display text with optional fixed decimal `precision`.
 */
export function formatNumericValue(value: number | null, precision?: number): string {
  if (value === null || !Number.isFinite(value)) return '';
  if (precision !== undefined && precision >= 0) {
    return value.toFixed(precision);
  }
  return String(value);
}

function normalizeMaxLength(maxLength: number | undefined): number | null {
  if (maxLength === undefined || !Number.isFinite(maxLength) || maxLength < 0) {
    return null;
  }
  return Math.trunc(maxLength);
}

function clipToMaxLength(value: string, maxLength: number | undefined): string {
  const norm = normalizeMaxLength(maxLength);
  return norm !== null && value.length > norm ? value.slice(0, norm) : value;
}

function resolvePrintableChar(event: KitKeyEvent): string | null {
  if (event.modifiers.control || event.modifiers.alt || event.modifiers.platform) {
    return null;
  }
  if (event.keyChar !== undefined && event.keyChar.length > 0 && event.keyChar >= ' ') {
    return event.keyChar;
  }
  if (event.key === 'Space') {
    return ' ';
  }
  if (event.key.length === 1 && event.key >= ' ') {
    return event.key;
  }
  return null;
}

function resolvePrecision(bounds: NumericBounds | undefined): number {
  if (
    bounds?.precision !== undefined &&
    Number.isFinite(bounds.precision) &&
    bounds.precision >= 0
  ) {
    return Math.min(8, Math.trunc(bounds.precision));
  }
  const step = bounds?.step;
  if (step === undefined || !Number.isFinite(step)) return 4;
  const text = String(step);
  const dot = text.indexOf('.');
  return dot === -1 ? 0 : Math.min(8, text.length - dot - 1);
}
