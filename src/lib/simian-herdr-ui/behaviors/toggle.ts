/**
 * Toggle behavior for binary (`switch`, `toggle`) and tri-state (`checkbox`)
 * controls: controlled and uncontrolled checked state, cancelable change details,
 * read-only and disabled guards, reset, and Space keyboard activation.
 *
 * Pure TypeScript with zero host imports.
 */

import type { KitKeyEvent, PrimitiveContext } from '../define-primitive.ts';
import { type ChangeDetails, type ChangeDispatchOptions, createChange } from '../store.ts';

export type CheckedValue = boolean | 'indeterminate';

export type ToggleChangeReason = 'press' | 'reset' | 'imperative';

export interface ToggleBehaviorOptions<Checked extends CheckedValue = boolean> {
  readonly checked?: Checked | undefined;
  readonly defaultChecked?: Checked | undefined;
  readonly onCheckedChange?:
    | ((checked: Checked, details: ChangeDetails<ToggleChangeReason>) => void)
    | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly required?: boolean | undefined;
}

export interface ToggleStateSlice<Checked extends CheckedValue = boolean> {
  readonly checked: Checked;
  readonly initialChecked: Checked;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
}

export interface ToggleBehavior<Checked extends CheckedValue = boolean> {
  readonly getChecked: () => Checked;
  readonly isChecked: () => boolean;
  readonly isIndeterminate: () => boolean;
  readonly setChecked: (
    next: Checked,
    details?: ChangeDispatchOptions<ToggleChangeReason>,
  ) => boolean;
  readonly toggle: (details?: ChangeDispatchOptions<ToggleChangeReason>) => boolean;
  readonly reset: () => boolean;
  readonly handleKeyDown: (
    event: KitKeyEvent,
    options?: { readonly allowEnter?: boolean | undefined },
  ) => boolean;
}

const SPACE_KEYS: ReadonlySet<string> = new Set(['Space', 'space', ' ']);
const ENTER_KEYS: ReadonlySet<string> = new Set(['Enter', 'enter']);

/**
 * Initializes the state slice required by `createToggle`.
 */
export function initialToggleState<Checked extends CheckedValue = boolean>(
  options: ToggleBehaviorOptions<Checked>,
  fallbackChecked: Checked = false as Checked,
): ToggleStateSlice<Checked> {
  const start = options.checked ?? options.defaultChecked ?? fallbackChecked;
  return {
    checked: start,
    initialChecked: options.defaultChecked ?? start,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    required: options.required === true,
  };
}

/**
 * Synchronizes controlled toggle options onto state.
 */
export function syncToggleState<Checked extends CheckedValue = boolean>(
  options: ToggleBehaviorOptions<Checked>,
): Partial<ToggleStateSlice<Checked>> {
  return {
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    required: options.required === true,
    ...(options.defaultChecked !== undefined ? { initialChecked: options.defaultChecked } : {}),
    ...(options.checked !== undefined ? { checked: options.checked } : {}),
  };
}

/**
 * Formats a `CheckedValue` into its WAI-ARIA `aria-checked` attribute string.
 */
export function formatAriaChecked(value: CheckedValue): 'true' | 'false' | 'mixed' {
  if (value === 'indeterminate') return 'mixed';
  return value ? 'true' : 'false';
}

/**
 * Attaches toggle behavior to a primitive context.
 */
export function createToggle<
  Checked extends CheckedValue,
  Options extends ToggleBehaviorOptions<Checked>,
  State extends ToggleStateSlice<Checked>,
>(
  context: Pick<PrimitiveContext<Options, State>, 'store' | 'options' | 'isControlled'> &
    Partial<Pick<PrimitiveContext<Options, State>, 'onOptions'>>,
): ToggleBehavior<Checked> {
  const change = createChange(context);

  const canMutate = (): boolean => {
    const snap = context.store.get();
    return !(snap.disabled || snap.readOnly);
  };

  const setChecked = (
    next: Checked,
    details?: ChangeDispatchOptions<ToggleChangeReason>,
  ): boolean => {
    if (!canMutate()) return false;
    return change('checked', next as State['checked'], {
      reason: details?.reason ?? 'imperative',
      source: details?.source,
    });
  };

  const toggle = (details?: ChangeDispatchOptions<ToggleChangeReason>): boolean => {
    if (!canMutate()) return false;
    const latest = change.latest('checked') as CheckedValue;
    const nextBool = latest !== true;
    return change('checked', nextBool as State['checked'], {
      reason: details?.reason ?? 'press',
      source: details?.source,
    });
  };

  const reset = (): boolean => {
    if (context.isControlled('checked')) return false;
    const initial = context.store.get().initialChecked;
    return change('checked', initial as State['checked'], {
      reason: 'reset',
      source: 'programmatic',
    });
  };

  const handleKeyDown = (
    event: KitKeyEvent,
    keyOpts?: { readonly allowEnter?: boolean | undefined },
  ): boolean => {
    const isSpace = SPACE_KEYS.has(event.key);
    const isEnter = keyOpts?.allowEnter === true && ENTER_KEYS.has(event.key);
    if (!(isSpace || isEnter)) return false;
    event.stopPropagation();
    if (event.isHeld) return false;
    return toggle({ reason: 'press', source: 'keyboard' });
  };

  return {
    getChecked: () => context.store.get().checked,
    isChecked: () => context.store.get().checked === true,
    isIndeterminate: () => context.store.get().checked === 'indeterminate',
    setChecked,
    toggle,
    reset,
    handleKeyDown,
  };
}
