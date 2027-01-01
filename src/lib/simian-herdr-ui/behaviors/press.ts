/**
 * Press activation behavior: synchronous and asynchronous action execution,
 * pending/busy re-entrancy protection, error capture and recovery, disabled
 * vs focusable-when-disabled gating, and Enter/Space keyboard activation.
 *
 * Pure TypeScript with zero host imports.
 */

import type { KitKeyEvent, KitPressEvent, PrimitiveContext } from '../define-primitive.ts';
import type { ChangeSource } from '../store.ts';

export interface PressActionDetails {
  readonly source: ChangeSource;
  readonly clickCount: number;
}

export interface PressBehaviorOptions {
  readonly disabled?: boolean | undefined;
  readonly focusableWhenDisabled?: boolean | undefined;
  readonly onPress?: ((details: PressActionDetails) => unknown) | undefined;
}

export interface PressStateSlice {
  readonly disabled: boolean;
  readonly focusableWhenDisabled: boolean;
  readonly pending: boolean;
  readonly error: unknown;
  readonly pressCount: number;
}

export interface PressBehavior {
  readonly isUnavailable: () => boolean;
  readonly isPending: () => boolean;
  readonly getError: () => unknown;
  readonly press: (event?: KitPressEvent) => boolean;
  readonly handleKeyDown: (event: KitKeyEvent) => boolean;
  readonly clearError: () => void;
}

const ACTIVATION_KEYS: ReadonlySet<string> = new Set(['Enter', 'enter', 'Space', 'space', ' ']);

/**
 * Initializes the state slice required by `createPress`.
 */
export function initialPressState(options: PressBehaviorOptions): PressStateSlice {
  return {
    disabled: options.disabled === true,
    focusableWhenDisabled: options.focusableWhenDisabled === true,
    pending: false,
    error: null,
    pressCount: 0,
  };
}

/**
 * Synchronizes controlled press options (`disabled`, `focusableWhenDisabled`) into state.
 */
export function syncPressState(options: PressBehaviorOptions): Partial<PressStateSlice> {
  return {
    disabled: options.disabled === true,
    focusableWhenDisabled: options.focusableWhenDisabled === true,
  };
}

/**
 * Attaches press activation behavior to a primitive's store and options.
 */
export function createPress<Options extends PressBehaviorOptions, State extends PressStateSlice>(
  context: Pick<PrimitiveContext<Options, State>, 'store' | 'options' | 'onDestroy'>,
): PressBehavior {
  let alive = true;
  let activeRunId = 0;

  context.onDestroy(() => {
    alive = false;
    activeRunId += 1;
  });

  const isUnavailable = (): boolean => {
    const snap = context.store.get();
    return snap.disabled || snap.pending;
  };

  const executePress = (event?: KitPressEvent): boolean => {
    event?.stopPropagation?.();
    if (isUnavailable()) {
      return false;
    }

    const source: ChangeSource = event?.source ?? 'pointer';
    const clickCount = event?.clickCount ?? 1;
    const prevCount = context.store.get().pressCount;
    context.store.set({ error: null, pressCount: prevCount + 1 } as Partial<State>);

    const handler = context.options().onPress;
    if (handler === undefined) {
      return true;
    }

    let result: unknown;
    try {
      result = handler({ source, clickCount });
    } catch (err: unknown) {
      context.store.set({ pending: false, error: err } as Partial<State>);
      return false;
    }

    if (isPromiseLike(result)) {
      activeRunId += 1;
      const runId = activeRunId;
      context.store.set({ pending: true } as Partial<State>);
      result.then(
        () => {
          if (!alive || runId !== activeRunId) return;
          context.store.set({ pending: false } as Partial<State>);
        },
        (err: unknown) => {
          if (!alive || runId !== activeRunId) return;
          context.store.set({ pending: false, error: err } as Partial<State>);
        },
      );
    }

    return true;
  };

  const handleKeyDown = (event: KitKeyEvent): boolean => {
    if (!ACTIVATION_KEYS.has(event.key)) {
      return false;
    }
    event.stopPropagation();
    if (event.isHeld) {
      return false;
    }
    return executePress({
      source: 'keyboard',
      clickCount: 1,
      modifiers: event.modifiers,
    });
  };

  return {
    isUnavailable,
    isPending: () => context.store.get().pending,
    getError: () => context.store.get().error,
    press: executePress,
    handleKeyDown,
    clearError: () => {
      context.store.set({ error: null } as Partial<State>);
    },
  };
}

/** Whether `value` can be awaited, such as the answer of an async press handler. */
export function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof (value as { then: unknown }).then === 'function'
  );
}
