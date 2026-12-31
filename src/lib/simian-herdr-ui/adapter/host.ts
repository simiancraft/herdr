/**
 * Retained lifecycle and focus-handle coordinator (`KitHost`) for `simian-herdr-ui`.
 *
 * - Retains `PrimitiveInstance` stores keyed by `component:id` across GPUI render passes
 *   so uncontrolled defaults, async pending actions, and roving focus memory survive redraws.
 * - Allocates and tracks native `FocusHandle`s, `InputState`s, and `TextareaState`s lazily
 *   from event/init contexts (never during `render`, where GPUI forbids live state allocation),
 *   releasing all retained handles on `dispose()`.
 * - Schedules delayed work exclusively through `cx.spawn` and `asyncCx.sleep(ms)` (zero JS timers).
 */

import { InputState, TextareaState } from 'gpui-base';
import type { AsyncContext, Context, FocusHandle, Task } from 'gpui-kit';
import type {
  DefinedPrimitive,
  PrimitiveBaseOptions,
  PrimitiveInstance,
  SlotDescriptor,
} from '../define-primitive.ts';
import type { ChangeSource } from '../store.ts';

interface KitInteractionRecord {
  readonly count: number;
  readonly lastTarget: string | null;
  readonly lastSource: ChangeSource | null;
}

interface KitInputStateInit {
  readonly placeholder?: string | undefined;
  readonly value?: string | undefined;
}

interface KitTextareaStateInit {
  readonly placeholder?: string | undefined;
  readonly value?: string | undefined;
  readonly rows?: number | undefined;
}

export type KitTabMoveResult = 'moved' | 'leave-start' | 'leave-end' | 'none';

interface KitTabStopRegistration {
  readonly address: string;
  readonly isTextEditor?: boolean | undefined;
  readonly onFocus?: ((cx: Context | AsyncContext) => void) | undefined;
  readonly onBlur?: (() => void) | undefined;
}

export interface KitHost {
  readonly use: <
    Options extends PrimitiveBaseOptions,
    State extends object,
    Api extends object,
    Slots extends Record<string, SlotDescriptor>,
  >(
    primitive: DefinedPrimitive<Options, State, Api, Slots>,
    options: Options,
  ) => PrimitiveInstance<Options, State, Api, Slots>;
  readonly getInstance: (componentName: string, id: string) => PrimitiveInstance | undefined;
  readonly instanceCount: () => number;
  readonly getFocusHandle: (partAddress: string) => FocusHandle | undefined;
  readonly ensureFocusHandle: (partAddress: string, cx: Context | AsyncContext) => FocusHandle;
  readonly getInputState: (partAddress: string) => InputState | undefined;
  readonly ensureInputState: (partAddress: string, init?: KitInputStateInit) => InputState;
  readonly getTextareaState: (partAddress: string) => TextareaState | undefined;
  readonly ensureTextareaState: (partAddress: string, init?: KitTextareaStateInit) => TextareaState;
  readonly focusPart: (partAddress: string, cx?: Context | AsyncContext) => void;
  readonly focusEditorPart: (partAddress: string) => void;
  readonly blurPart: (partAddress: string) => void;
  readonly clearFocus: () => void;
  readonly isPartFocused: (partAddress: string) => boolean;
  readonly focusedPartAddress: () => string | null;
  readonly hasFocusedPart: () => boolean;
  readonly beginTabOrderPass: () => void;
  readonly registerTabStop: (stop: KitTabStopRegistration) => void;
  readonly focusBoundary: (edge: 'first' | 'last', cx: Context | AsyncContext) => boolean;
  readonly moveFocus: (direction: 'next' | 'prev', cx: Context | AsyncContext) => KitTabMoveResult;
  readonly recordInteraction: (target: string, source: ChangeSource) => void;
  readonly interactions: () => KitInteractionRecord;
  readonly schedule: (cx: Context | AsyncContext, delayMs: number, work: () => void) => Task;
  readonly dispose: () => void;
}

/**
 * Formats the canonical address of a rendered part for focus tracking.
 */
export function formatPartAddress(instanceId: string, slot: string, key: string): string {
  return key.length > 0 ? `${instanceId}:${slot}:${key}` : `${instanceId}:${slot}`;
}

/**
 * Creates a retained `KitHost` scoped to a view or controller lifetime.
 */
export function createKitHost(): KitHost {
  const instances = new Map<string, PrimitiveInstance>();
  const focusHandles = new Map<string, FocusHandle>();
  const inputStates = new Map<string, InputState>();
  const textareaStates = new Map<string, TextareaState>();
  const tasks = new Set<Task>();
  const tabStops: KitTabStopRegistration[] = [];
  const tabStopIndices = new Map<string, number>();
  let activeFocusAddress: string | null = null;
  let interactionCount = 0;
  let lastTarget: string | null = null;
  let lastSource: ChangeSource | null = null;
  let disposed = false;

  const ensureFocusHandle = (partAddress: string, cx: Context | AsyncContext): FocusHandle => {
    const existing = focusHandles.get(partAddress);
    if (existing !== undefined) {
      return existing;
    }
    const created = cx.focus_handle();
    focusHandles.set(partAddress, created);
    return created;
  };

  const resolveActiveFocusAddress = (): string | null => {
    if (activeFocusAddress === null) {
      return null;
    }
    if (inputStates.has(activeFocusAddress) || textareaStates.has(activeFocusAddress)) {
      return activeFocusAddress;
    }
    const handle = focusHandles.get(activeFocusAddress);
    if (handle !== undefined && !handle.is_focused()) {
      return null;
    }
    return activeFocusAddress;
  };

  const blurNativeEditors = (address: string): void => {
    inputStates.get(address)?.blur();
    textareaStates.get(address)?.blur();
  };

  const notifyTabStopBlur = (address: string): void => {
    const idx = tabStopIndices.get(address);
    if (idx !== undefined) {
      tabStops[idx]?.onBlur?.();
    }
  };

  const clearFocus = (): void => {
    if (activeFocusAddress !== null) {
      const prev = activeFocusAddress;
      activeFocusAddress = null;
      blurNativeEditors(prev);
      notifyTabStopBlur(prev);
    }
  };

  const activateTabStop = (stop: KitTabStopRegistration, cx: Context | AsyncContext): void => {
    const prev = resolveActiveFocusAddress();
    activeFocusAddress = stop.address;
    if (prev !== null && prev !== stop.address) {
      blurNativeEditors(prev);
      notifyTabStopBlur(prev);
    }
    if (stop.isTextEditor === true && stop.onFocus !== undefined) {
      stop.onFocus(cx);
    } else {
      const handle = ensureFocusHandle(stop.address, cx);
      handle.focus();
      stop.onFocus?.(cx);
    }
  };

  return {
    use: <
      Options extends PrimitiveBaseOptions,
      State extends object,
      Api extends object,
      Slots extends Record<string, SlotDescriptor>,
    >(
      primitive: DefinedPrimitive<Options, State, Api, Slots>,
      options: Options,
    ): PrimitiveInstance<Options, State, Api, Slots> => {
      const explicitId = options.id ?? 'default';
      const cacheKey = `${primitive.definitionName}:${explicitId}`;
      const normalizedOptions =
        options.id === explicitId ? options : { ...options, id: explicitId };
      const existing = instances.get(cacheKey) as
        | PrimitiveInstance<Options, State, Api, Slots>
        | undefined;
      if (existing !== undefined) {
        existing.setOptions(normalizedOptions);
        return existing;
      }
      const created = primitive.create(normalizedOptions);
      instances.set(cacheKey, created as unknown as PrimitiveInstance);
      return created;
    },
    getInstance: (componentName: string, id: string) => instances.get(`${componentName}:${id}`),
    instanceCount: () => instances.size,
    getFocusHandle: (partAddress: string) => focusHandles.get(partAddress),
    ensureFocusHandle,
    getInputState: (partAddress: string) => inputStates.get(partAddress),
    ensureInputState: (partAddress: string, init?: KitInputStateInit): InputState => {
      const existing = inputStates.get(partAddress);
      if (existing !== undefined) {
        return existing;
      }
      const created = InputState.new({
        ...(init?.placeholder !== undefined ? { placeholder: init.placeholder } : {}),
        ...(init?.value !== undefined ? { value: init.value } : {}),
      });
      inputStates.set(partAddress, created);
      return created;
    },
    getTextareaState: (partAddress: string) => textareaStates.get(partAddress),
    ensureTextareaState: (partAddress: string, init?: KitTextareaStateInit): TextareaState => {
      const existing = textareaStates.get(partAddress);
      if (existing !== undefined) {
        return existing;
      }
      const created = TextareaState.new({
        ...(init?.placeholder !== undefined ? { placeholder: init.placeholder } : {}),
        ...(init?.value !== undefined ? { value: init.value } : {}),
        ...(init?.rows !== undefined ? { rows: init.rows } : {}),
      });
      textareaStates.set(partAddress, created);
      return created;
    },
    focusPart: (partAddress: string, cx?: Context | AsyncContext) => {
      if (activeFocusAddress !== null && activeFocusAddress !== partAddress) {
        blurNativeEditors(activeFocusAddress);
      }
      activeFocusAddress = partAddress;
      if (cx !== undefined) {
        const handle = ensureFocusHandle(partAddress, cx);
        handle.focus();
      } else {
        focusHandles.get(partAddress)?.focus();
      }
    },
    focusEditorPart: (partAddress: string) => {
      if (activeFocusAddress !== null && activeFocusAddress !== partAddress) {
        blurNativeEditors(activeFocusAddress);
      }
      activeFocusAddress = partAddress;
    },
    blurPart: (partAddress: string) => {
      if (activeFocusAddress === partAddress) {
        activeFocusAddress = null;
      }
    },
    clearFocus,
    isPartFocused: (partAddress: string): boolean => {
      const current = resolveActiveFocusAddress();
      if (current !== null) {
        return current === partAddress;
      }
      if (activeFocusAddress !== null) {
        return false;
      }
      const handle = focusHandles.get(partAddress);
      return handle?.is_focused() === true;
    },
    focusedPartAddress: () => resolveActiveFocusAddress(),
    hasFocusedPart: () => resolveActiveFocusAddress() !== null,
    beginTabOrderPass: () => {
      tabStops.length = 0;
      tabStopIndices.clear();
    },
    registerTabStop: (stop: KitTabStopRegistration) => {
      const existingIdx = tabStopIndices.get(stop.address);
      if (existingIdx !== undefined) {
        if (tabStops[existingIdx]?.isTextEditor === true && stop.isTextEditor !== true) {
          return;
        }
        tabStops[existingIdx] = stop;
        return;
      }
      tabStopIndices.set(stop.address, tabStops.length);
      tabStops.push(stop);
    },
    focusBoundary: (edge: 'first' | 'last', cx: Context | AsyncContext): boolean => {
      const target = edge === 'first' ? tabStops[0] : tabStops[tabStops.length - 1];
      if (target === undefined) {
        return false;
      }
      activateTabStop(target, cx);
      return true;
    },
    moveFocus: (direction: 'next' | 'prev', cx: Context | AsyncContext): KitTabMoveResult => {
      const current = resolveActiveFocusAddress();
      if (current === null) {
        return 'none';
      }
      if (tabStops.length === 0) {
        clearFocus();
        return direction === 'next' ? 'leave-end' : 'leave-start';
      }
      let idx = tabStopIndices.get(current);
      if (idx === undefined) {
        const colonIdx = current.indexOf(':');
        if (colonIdx > 0) {
          const instancePrefix = current.slice(0, colonIdx + 1);
          for (let i = 0; i < tabStops.length; i += 1) {
            if (tabStops[i]?.address.startsWith(instancePrefix)) {
              idx = i;
              break;
            }
          }
        }
      }
      if (idx === undefined) {
        const fallback = direction === 'next' ? tabStops[0] : tabStops[tabStops.length - 1];
        if (fallback === undefined) {
          clearFocus();
          return direction === 'next' ? 'leave-end' : 'leave-start';
        }
        activateTabStop(fallback, cx);
        return 'moved';
      }
      const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
      if (nextIdx < 0) {
        clearFocus();
        return 'leave-start';
      }
      if (nextIdx >= tabStops.length) {
        clearFocus();
        return 'leave-end';
      }
      const target = tabStops[nextIdx];
      if (target === undefined) {
        clearFocus();
        return direction === 'next' ? 'leave-end' : 'leave-start';
      }
      activateTabStop(target, cx);
      return 'moved';
    },
    recordInteraction: (target: string, source: ChangeSource) => {
      interactionCount += 1;
      lastTarget = target;
      lastSource = source;
    },
    interactions: () => ({
      count: interactionCount,
      lastTarget,
      lastSource,
    }),
    schedule: (cx: Context | AsyncContext, delayMs: number, work: () => void): Task => {
      const safeDelay = Math.max(0, delayMs);
      const task = cx.spawn(async (asyncCx) => {
        await asyncCx.sleep(safeDelay);
        if (disposed) return;
        work();
        asyncCx.notify();
      });
      tasks.add(task);
      return task;
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const task of tasks) {
        task.cancel();
      }
      tasks.clear();
      for (const instance of instances.values()) {
        instance.destroy();
      }
      instances.clear();
      for (const handle of focusHandles.values()) {
        handle.release();
      }
      focusHandles.clear();
      for (const inputState of inputStates.values()) {
        inputState.release();
      }
      inputStates.clear();
      for (const textareaState of textareaStates.values()) {
        textareaState.release();
      }
      textareaStates.clear();
      tabStops.length = 0;
      tabStopIndices.clear();
      activeFocusAddress = null;
    },
  };
}
