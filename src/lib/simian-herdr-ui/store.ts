/**
 * Reactive state store, controlled/uncontrolled change dispatcher with cancelable
 * `ChangeDetails`, and external imperative controller handle for kit primitives.
 *
 * Pure TypeScript with zero host imports.
 */

export type ChangeSource = 'pointer' | 'keyboard' | 'programmatic' | 'agent';

type SharedChangeReason =
  | 'press'
  | 'trigger-press'
  | 'trigger-hover'
  | 'trigger-focus'
  | 'item-press'
  | 'close-press'
  | 'list-navigation'
  | 'outside-press'
  | 'escape-key'
  | 'focus-out'
  | 'focus-in'
  | 'clear-press'
  | 'input-change'
  | 'input-commit'
  | 'step-key'
  | 'track-press'
  | 'drag'
  | 'increment-press'
  | 'decrement-press'
  | 'wheel'
  | 'timeout'
  | 'reset'
  | 'imperative';

export interface ChangeDetails<Reason extends string = string> {
  readonly reason: Reason;
  readonly source: ChangeSource;
  readonly cancel: () => void;
  readonly canceled: boolean;
}

export interface ChangeDispatchOptions<Reason extends string = string> {
  readonly reason?: Reason | undefined;
  readonly source?: ChangeSource | undefined;
}

type StoreListener<State extends object> = (
  state: State,
  changedKeys: ReadonlySet<keyof State>,
) => void;

export interface Store<State extends object> {
  readonly get: () => State;
  readonly set: (partial: Partial<State>) => boolean;
  readonly subscribe: (listener: StoreListener<State>) => () => void;
  readonly version: () => number;
}

export interface ChangeContext<Options extends object, State extends object> {
  readonly store: Store<State>;
  readonly options: () => Options;
  readonly isControlled: (key: keyof State & string) => boolean;
  readonly onOptions?: ((listener: (next: Options) => void) => void) | undefined;
}

export interface ChangeHelper<State extends object> {
  <K extends keyof State & string, Reason extends string = SharedChangeReason>(
    key: K,
    nextValue: State[K],
    details?: ChangeDispatchOptions<Reason>,
  ): boolean;
  readonly latest: <K extends keyof State & string>(key: K) => State[K];
}

export interface ControllerHandle<Api extends object> {
  readonly current: () => Api | null;
  readonly attach: (api: Api) => () => void;
  readonly call: <R>(fn: (api: Api) => R) => R | undefined;
}

const PROGRAMMATIC_REASONS: ReadonlySet<string> = new Set(['imperative', 'reset', 'timeout']);

/**
 * Compares two state values using `Object.is`, plus shallow array equality so
 * controlled string lists (`value: ['a']`) do not trigger redundant notifications.
 */
export function sameStateValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i += 1) {
      if (!Object.is(left[i], right[i])) return false;
    }
    return true;
  }
  return false;
}

/**
 * Creates a lightweight synchronous reactive store for a primitive instance.
 */
export function createStore<State extends object>(initial: State): Store<State> {
  let current: State = { ...initial };
  let rev = 0;
  const listeners = new Set<StoreListener<State>>();

  return {
    get: () => current,
    set: (partial: Partial<State>): boolean => {
      const changed = new Set<keyof State>();
      for (const rawKey of Object.keys(partial) as Array<keyof State>) {
        if (!(rawKey in partial)) continue;
        const incoming = partial[rawKey];
        if (incoming === undefined && !(rawKey in current)) continue;
        if (!sameStateValue(current[rawKey], incoming)) {
          changed.add(rawKey);
        }
      }
      if (changed.size === 0) return false;
      current = { ...current, ...partial };
      rev += 1;
      for (const listener of [...listeners]) {
        listener(current, changed);
      }
      return true;
    },
    subscribe: (listener: StoreListener<State>): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    version: () => rev,
  };
}

/**
 * Constructs a cancelable `ChangeDetails<Reason>` envelope for `on<Key>Change` callbacks.
 */
export function createChangeDetails<Reason extends string>(
  reason: Reason,
  explicitSource?: ChangeSource | undefined,
): ChangeDetails<Reason> {
  const resolvedSource: ChangeSource =
    explicitSource ?? (PROGRAMMATIC_REASONS.has(reason) ? 'programmatic' : 'pointer');
  let isCanceled = false;
  return {
    reason,
    source: resolvedSource,
    cancel: () => {
      isCanceled = true;
    },
    get canceled(): boolean {
      return isCanceled;
    },
  };
}

/**
 * Builds the `change(key, nextValue, details)` dispatcher for a primitive's `api`.
 *
 * - Invokes `options().on<Key>Change?.(nextValue, details)` when present.
 * - Respects `details.cancel()` in uncontrolled mode.
 * - Writes `store.set({ [key]: nextValue })` only when the key is uncontrolled;
 *   controlled keys wait for `sync(options)` on the next render/setOptions pass,
 *   while `change.latest(key)` tracks in-flight proposed values within the same tick.
 */
export function createChange<Options extends object, State extends object>(
  ctx: ChangeContext<Options, State>,
): ChangeHelper<State> {
  const pendingValues = new Map<string, unknown>();

  ctx.store.subscribe((_next, changedKeys) => {
    for (const k of changedKeys) {
      pendingValues.delete(String(k));
    }
  });

  ctx.onOptions?.(() => {
    for (const key of [...pendingValues.keys()]) {
      if (ctx.isControlled(key as keyof State & string)) {
        pendingValues.delete(key);
      }
    }
  });

  const dispatch = <K extends keyof State & string, Reason extends string = SharedChangeReason>(
    key: K,
    nextValue: State[K],
    dispatchOpts?: ChangeDispatchOptions<Reason>,
  ): boolean => {
    const currentVal = pendingValues.has(key)
      ? (pendingValues.get(key) as State[K])
      : ctx.store.get()[key];
    if (sameStateValue(currentVal, nextValue)) {
      return false;
    }

    const reason = (dispatchOpts?.reason ?? 'imperative') as Reason;
    const details = createChangeDetails(reason, dispatchOpts?.source);
    const cbName = `on${capitalizeKey(key)}Change`;
    const optsRecord = ctx.options() as Record<string, unknown>;
    const callback = optsRecord[cbName];

    if (typeof callback === 'function') {
      (callback as (val: State[K], det: ChangeDetails<Reason>) => void)(nextValue, details);
    }

    if (!ctx.isControlled(key)) {
      if (details.canceled) {
        return false;
      }
      pendingValues.set(key, nextValue);
      ctx.store.set({ [key]: nextValue } as unknown as Partial<State>);
      pendingValues.delete(key);
      return true;
    }

    if (details.canceled) {
      return false;
    }
    pendingValues.set(key, nextValue);
    return true;
  };

  return Object.assign(dispatch, {
    latest: <K extends keyof State & string>(key: K): State[K] => {
      if (pendingValues.has(key)) {
        return pendingValues.get(key) as State[K];
      }
      return ctx.store.get()[key];
    },
  });
}

/**
 * Creates a typed external controller handle that binds to a primitive instance's `api`.
 */
export function createController<Api extends object>(): ControllerHandle<Api> {
  let bound: Api | null = null;
  return {
    current: () => bound,
    attach: (api: Api): (() => void) => {
      bound = api;
      return () => {
        if (bound === api) {
          bound = null;
        }
      };
    },
    call: <R>(fn: (api: Api) => R): R | undefined => {
      if (bound === null) return undefined;
      return fn(bound);
    },
  };
}

function capitalizeKey(key: string): string {
  if (key.length === 0) return key;
  return `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}
