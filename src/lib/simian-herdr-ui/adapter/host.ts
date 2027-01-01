/**
 * Retained lifecycle and focus-handle coordinator (`KitHost`) for `simian-herdr-ui`.
 *
 * - Retains `PrimitiveInstance` stores keyed by `component:id` across GPUI render passes
 *   so uncontrolled defaults, async pending actions, and roving focus memory survive redraws.
 * - Allocates and tracks native `FocusHandle`s, `InputState`s, and `TextareaState`s lazily
 *   from event/init/task contexts (never during `render`, where GPUI forbids live state allocation),
 *   releasing all retained handles on `dispose()`.
 * - Delegates render-pass tab-stop ordering, modal-layer containment, and Escape routing to
 *   `createTabOrderCoordinator` (`adapter/tab-order.ts`).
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
import { currentDrawing, type Drawing } from './cut-render.ts';
import {
  createTabOrderCoordinator,
  type KitEscapeLayerRegistration,
  type KitModalLayerRegistration,
  type KitTabMoveResult,
  type KitTabStopRegistration,
} from './tab-order.ts';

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

/** The part that gets the keys from a press on another one. */
export interface KeysTarget {
  readonly address: string;
  /** A text field takes the keys with its native editor, any other part with its focus handle. */
  readonly isTextField: boolean;
}

/** Gives the keys of a part that is gone to the page; `by` says how the part had got them. */
export type KeysGone = (by: 'press' | 'keyboard') => void;

const FOCUS_SYNC_SLEEP_MS = 8;
const FOCUS_SYNC_MAX_WAITS = 12;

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
  /** For events and tasks; a render asks with `requestFocus`, because Herdr refuses this there. */
  readonly focusPart: (partAddress: string, cx?: Context | AsyncContext) => void;
  /** For a press, which calls the part's `onFocus` itself. */
  readonly focusPressedPart: (partAddress: string, cx: Context) => void;
  /** For a press on a part that is gone after it: the target gets the keys, at once and only once. */
  readonly passKeys: (target: KeysTarget, cx: Context) => void;
  /** For renders; the focus moves after the drawing. */
  readonly requestFocus: (partAddress: string) => void;
  readonly focusEditorPart: (partAddress: string) => void;
  readonly blurPart: (partAddress: string) => void;
  readonly clearFocus: () => void;
  readonly isPartFocused: (partAddress: string) => boolean;
  readonly focusedPartAddress: () => string | null;
  readonly hasFocusedPart: () => boolean;
  /** True while the focused part is a text field, which needs every key that is typed. */
  readonly isTextFieldFocused: () => boolean;
  readonly beginTabOrderPass: () => void;
  readonly registerTabStop: (stop: KitTabStopRegistration) => void;
  readonly unregisterTabStops: (addresses: readonly string[]) => void;
  readonly registerModalLayer: (layer: KitModalLayerRegistration) => void;
  readonly releaseModalLayer: (layerId: string, restoreFocus?: boolean) => void;
  readonly hasActiveModalLayer: () => boolean;
  readonly activeTabStopAddresses: () => readonly string[];
  readonly registerEscapeLayer: (layer: KitEscapeLayerRegistration) => void;
  readonly releaseEscapeLayer: (layerId: string) => void;
  readonly registerPartEscapeHandler: (partAddress: string, onEscape: () => boolean) => void;
  readonly handleEscape: (cx: Context) => boolean;
  /** Asks only the part with the keys, and no open dialog or drawer. */
  readonly handlePartEscape: () => boolean;
  /** A pressed part has the focus, and no drawing has tied it to its handle yet. */
  readonly isFocusSyncPending: () => boolean;
  /** A drawing has tied the part to its focus handle. */
  readonly settleFocusSync: (partAddress: string) => void;
  readonly consumePendingFocusSync: (cx: Context | AsyncContext) => boolean;
  readonly scheduleFocusSync: (cx: Context) => void;
  /** Between drawings: gives the keys to the page when the part that had them is no longer drawn. */
  readonly returnGoneKeys: () => void;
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
 *
 * `drawing` names the render that runs now. Give it when that render is watched by another copy of
 * the kit. `onKeysGone` is called after a press that took the pressed part away.
 */
export function createKitHost(
  drawing: () => Drawing | null = currentDrawing,
  onKeysGone?: KeysGone,
): KitHost {
  const instances = new Map<string, PrimitiveInstance>();
  const focusHandles = new Map<string, FocusHandle>();
  const inputStates = new Map<string, InputState>();
  const textareaStates = new Map<string, TextareaState>();
  const tasks = new Set<Task>();
  let focusSyncTask: Task | null = null;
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
    tabOrder.requestFocusSync();
    return created;
  };

  const hasNativeEditor = (partAddress: string): boolean =>
    inputStates.has(partAddress) || textareaStates.has(partAddress);

  const tabOrder = createTabOrderCoordinator({
    ensureFocusHandle,
    getFocusHandle: (partAddress) => focusHandles.get(partAddress),
    hasNativeEditor,
    currentDrawing: drawing,
    blurNativeEditors: (partAddress) => {
      inputStates.get(partAddress)?.blur();
      textareaStates.get(partAddress)?.blur();
    },
  });

  const returnGoneKeys = (): void => {
    if (onKeysGone === undefined) return;
    const by = tabOrder.dropGoneFocus();
    if (by !== null) onKeysGone(by);
  };

  const scheduleFocusSync = (cx: Context): void => {
    if (typeof cx.spawn !== 'function') {
      return;
    }
    if (focusSyncTask !== null) {
      focusSyncTask.cancel();
      tasks.delete(focusSyncTask);
      focusSyncTask = null;
    }
    const targetPass = tabOrder.renderPassCount() + 1;
    const task = cx.spawn(async (asyncCx) => {
      let waits = 0;
      while (!disposed && tabOrder.renderPassCount() < targetPass && waits < FOCUS_SYNC_MAX_WAITS) {
        await asyncCx.sleep(FOCUS_SYNC_SLEEP_MS);
        waits += 1;
      }
      if (disposed || focusSyncTask !== task) {
        tasks.delete(task);
        return;
      }
      returnGoneKeys();
      if (tabOrder.consumePendingFocusSync(asyncCx)) {
        const trackedPass = tabOrder.renderPassCount() + 1;
        asyncCx.notify();
        let paintWaits = 0;
        while (
          !disposed &&
          focusSyncTask === task &&
          tabOrder.renderPassCount() < trackedPass &&
          paintWaits < FOCUS_SYNC_MAX_WAITS
        ) {
          await asyncCx.sleep(FOCUS_SYNC_SLEEP_MS);
          paintWaits += 1;
        }
        if (!disposed && focusSyncTask === task) {
          tabOrder.reassertActiveFocus(asyncCx);
        }
      }
      tasks.delete(task);
      if (focusSyncTask === task) {
        focusSyncTask = null;
      }
    });
    focusSyncTask = task;
    tasks.add(task);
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
    focusPart: tabOrder.focusPart,
    focusPressedPart: tabOrder.focusPressedPart,
    passKeys: (target: KeysTarget, cx: Context): void => {
      if (!target.isTextField) {
        tabOrder.focusPressedPart(target.address, cx);
        return;
      }
      tabOrder.requestFocus(target.address);
      tabOrder.consumePendingFocusSync(cx);
    },
    requestFocus: tabOrder.requestFocus,
    focusEditorPart: tabOrder.focusEditorPart,
    blurPart: tabOrder.blurPart,
    clearFocus: tabOrder.clearFocus,
    isPartFocused: tabOrder.isPartFocused,
    focusedPartAddress: tabOrder.focusedPartAddress,
    hasFocusedPart: tabOrder.hasFocusedPart,
    isTextFieldFocused: () => {
      const focused = tabOrder.focusedPartAddress();
      return focused !== null && hasNativeEditor(focused);
    },
    beginTabOrderPass: tabOrder.beginTabOrderPass,
    registerTabStop: tabOrder.registerTabStop,
    unregisterTabStops: tabOrder.unregisterTabStops,
    registerModalLayer: tabOrder.registerModalLayer,
    releaseModalLayer: tabOrder.releaseModalLayer,
    hasActiveModalLayer: tabOrder.hasActiveModalLayer,
    activeTabStopAddresses: tabOrder.activeTabStopAddresses,
    registerEscapeLayer: tabOrder.registerEscapeLayer,
    releaseEscapeLayer: tabOrder.releaseEscapeLayer,
    registerPartEscapeHandler: tabOrder.registerPartEscapeHandler,
    handleEscape: (cx: Context): boolean => {
      const handled = tabOrder.handleEscape();
      if (handled) {
        scheduleFocusSync(cx);
      }
      return handled;
    },
    handlePartEscape: tabOrder.handlePartEscape,
    isFocusSyncPending: tabOrder.isFocusSyncPending,
    settleFocusSync: tabOrder.settleFocusSync,
    consumePendingFocusSync: tabOrder.consumePendingFocusSync,
    scheduleFocusSync,
    returnGoneKeys,
    focusBoundary: tabOrder.focusBoundary,
    moveFocus: tabOrder.moveFocus,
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
      focusSyncTask = null;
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
      tabOrder.reset();
    },
  };
}
