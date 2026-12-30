/**
 * Retained lifecycle and focus-handle coordinator (`KitHost`) for `simian-herdr-ui`.
 *
 * - Retains `PrimitiveInstance` stores keyed by `component:id` across GPUI render passes
 *   so uncontrolled defaults, async pending actions, and roving focus memory survive redraws.
 * - Allocates and tracks native `FocusHandle`s lazily from event/init contexts (never during
 *   `render`, where GPUI forbids `cx.focus_handle()`), releasing all handles on `dispose()`.
 * - Schedules delayed work exclusively through `cx.spawn` and `asyncCx.sleep(ms)` (zero JS timers).
 */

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
  readonly focusPart: (partAddress: string, cx?: Context | AsyncContext) => void;
  readonly blurPart: (partAddress: string) => void;
  readonly isPartFocused: (partAddress: string) => boolean;
  readonly focusedPartAddress: () => string | null;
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
  const tasks = new Set<Task>();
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
      const existing = instances.get(cacheKey) as
        | PrimitiveInstance<Options, State, Api, Slots>
        | undefined;
      if (existing !== undefined) {
        existing.setOptions({ ...options, id: explicitId });
        return existing;
      }
      const created = primitive.create({ ...options, id: explicitId });
      instances.set(cacheKey, created as unknown as PrimitiveInstance);
      return created;
    },
    getInstance: (componentName: string, id: string) => instances.get(`${componentName}:${id}`),
    instanceCount: () => instances.size,
    getFocusHandle: (partAddress: string) => focusHandles.get(partAddress),
    ensureFocusHandle,
    focusPart: (partAddress: string, cx?: Context | AsyncContext) => {
      activeFocusAddress = partAddress;
      if (cx !== undefined) {
        const handle = ensureFocusHandle(partAddress, cx);
        handle.focus();
      } else {
        focusHandles.get(partAddress)?.focus();
      }
    },
    blurPart: (partAddress: string) => {
      if (activeFocusAddress === partAddress) {
        activeFocusAddress = null;
      }
    },
    isPartFocused: (partAddress: string): boolean => {
      if (activeFocusAddress === partAddress) return true;
      const handle = focusHandles.get(partAddress);
      return handle?.is_focused() === true;
    },
    focusedPartAddress: () => activeFocusAddress,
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
      activeFocusAddress = null;
    },
  };
}
