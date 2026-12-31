/**
 * `definePrimitive`: registers a headless UI component's options schema, state,
 * controlled-prop sync, behavior-backed API, and typed slots with compile-time
 * role, focus, press, key-handler, and ARIA state enforcement.
 *
 * Renders nothing and imports zero host modules.
 */

import type {
  AttrMap,
  BaseSlotProps,
  DefinedPrimitive,
  EvaluatedPart,
  InternalSlotRuntime,
  KitKeyEvent,
  KitModifiers,
  KitPointerEvent,
  KitPressEvent,
  KitWheelEvent,
  PrimitiveBaseOptions,
  PrimitiveContext,
  PrimitiveDefinitionInput,
  PrimitiveInstance,
  PropSpec,
  RegisteredPartRecord,
  SlotDescriptor,
  SlotEventContext,
  SlotFactory,
  SlotPartStateOf,
  SlotPropsOf,
  SlotRenderContext,
} from './primitive-types.ts';
import {
  auditRoleAttributes,
  type FocusMode,
  findUnmetSlotNeeds,
  type HandledKey,
} from './roles.ts';
import { type ControllerHandle, createStore, sameStateValue } from './store.ts';

export type {
  AttrMap,
  BaseSlotProps,
  DefinedPrimitive,
  EvaluatedPart,
  KitKeyEvent,
  KitModifiers,
  KitPointerEvent,
  KitPressEvent,
  KitWheelEvent,
  PrimitiveBaseOptions,
  PrimitiveContext,
  PrimitiveInstance,
  SlotDescriptor,
};

const DEFAULT_CONTROLLED_KEYS = ['open', 'value', 'checked'] as const;
const EMPTY_SLOT_PROPS: Readonly<Record<string, unknown>> = {};
const EMPTY_ATTRS: AttrMap = {};
const EMPTY_HANDLED_KEYS: readonly HandledKey[] = [];
const NOOP_PRESS = (_event?: KitPressEvent): void => {};
let autoInstanceCounter = 0;

/**
 * Registers a headless UI component definition and returns an instantiable
 * primitive factory with full slot and API type inference.
 */
export function definePrimitive<
  Options extends PrimitiveBaseOptions,
  State extends object,
  Api extends object,
  Slots extends Record<string, SlotDescriptor>,
>(
  definition: PrimitiveDefinitionInput<Options, State, Api, Slots>,
): DefinedPrimitive<Options, State, Api, Slots> {
  const builtSlots = definition.slots(
    ((slotDef: InternalSlotRuntime<State, Api, BaseSlotProps, object>) =>
      slotDef as unknown as SlotDescriptor) as unknown as SlotFactory<State, Api>,
  );

  for (const [slotName, rawDef] of Object.entries(builtSlots)) {
    const slotDef = rawDef as InternalSlotRuntime<State, Api, BaseSlotProps, object>;
    const unmet = findUnmetSlotNeeds(slotDef.role, slotDef);
    if (unmet.length > 0) {
      throw new Error(
        `[${definition.name}] slot "${slotName}" with role "${slotDef.role ?? 'none'}" is missing required declarations: ${unmet.join(', ')}`,
      );
    }
  }

  const computedSlotNames: Record<string, string> = {};
  for (const slotKey of Object.keys(builtSlots)) {
    computedSlotNames[slotKey] =
      slotKey === 'root' ? definition.name : `${definition.name}-${slotKey}`;
  }

  const instantiate = (initialOptions: Options): PrimitiveInstance<Options, State, Api, Slots> => {
    autoInstanceCounter += 1;
    const instanceId = initialOptions.id ?? `${definition.name}-${autoInstanceCounter}`;
    let currentOptions: Options = { ...initialOptions, id: instanceId };

    const baseState = definition.state(currentOptions);
    const initialSync = definition.sync ? definition.sync(currentOptions, baseState) : undefined;
    const mergedInitial = initialSync ? { ...baseState, ...initialSync } : baseState;
    const store = createStore<State>(mergedInitial);

    const controlledCandidates: readonly string[] =
      definition.controlled ?? DEFAULT_CONTROLLED_KEYS.filter((k) => k in mergedInitial);

    if (currentOptions.strict !== false) {
      validateControlledOptions(definition.name, instanceId, controlledCandidates, currentOptions);
    }

    const isControlled = (key: keyof State & string): boolean => {
      if (!controlledCandidates.includes(key)) return false;
      return (currentOptions as Record<string, unknown>)[key] !== undefined;
    };

    const optionListeners: Array<(next: Options) => void> = [];
    const destroyCallbacks: Array<() => void> = [];
    const registeredParts = new Map<string, RegisteredPartRecord>();
    let renderOrderSeq = 0;
    let destroyed = false;
    let controllerCleanup: (() => void) | null = null;

    const context: PrimitiveContext<Options, State, keyof Slots & string> = {
      id: instanceId,
      name: definition.name,
      store,
      options: () => currentOptions,
      isControlled,
      onOptions: (listener) => {
        optionListeners.push(listener);
      },
      onDestroy: (cleanup) => {
        destroyCallbacks.push(cleanup);
      },
      partsOf: (slotName) => {
        const matches: RegisteredPartRecord[] = [];
        for (const rec of registeredParts.values()) {
          if (rec.slot === slotName) {
            matches.push(rec);
          }
        }
        return matches.sort((a, b) => a.order - b.order);
      },
      partProps: <P extends object = BaseSlotProps>(slotName: keyof Slots & string, key = '') => {
        const found = registeredParts.get(key.length > 0 ? `${slotName}:${key}` : slotName);
        return found?.props as P | undefined;
      },
    };

    const api = definition.api(context);

    if (definition.agent?.actions !== undefined) {
      for (const actionName of definition.agent.actions) {
        if (typeof (api as Record<string, unknown>)[actionName] !== 'function') {
          throw new Error(
            `[${definition.name}] agent.actions lists "${actionName}", which is not a method on api`,
          );
        }
      }
    }

    controllerCleanup = bindControllerOption(currentOptions, api);

    const evaluatePart = <S extends keyof Slots & string>(
      slotName: S,
      rawProps?: SlotPropsOf<Slots[S]>,
    ): EvaluatedPart<SlotPartStateOf<Slots[S]>, SlotPropsOf<Slots[S]>> => {
      const slotDef = builtSlots[slotName] as unknown as
        | InternalSlotRuntime<State, Api, SlotPropsOf<Slots[S]>, SlotPartStateOf<Slots[S]>>
        | undefined;
      if (slotDef === undefined) {
        throw new Error(`[${definition.name}] unknown slot "${slotName}"`);
      }

      const props = (rawProps ?? EMPTY_SLOT_PROPS) as SlotPropsOf<Slots[S]>;
      const partKey =
        rawProps !== undefined ? resolvePartKey(props as Record<string, unknown>) : '';
      const mapKey = partKey.length > 0 ? `${slotName}:${partKey}` : slotName;

      const existing = registeredParts.get(mapKey);
      if (existing !== undefined) {
        existing.props = props;
      } else {
        renderOrderSeq += 1;
        registeredParts.set(mapKey, {
          slot: slotName,
          key: partKey,
          props,
          order: renderOrderSeq,
        });
      }

      const snapshot = store.get();
      const renderCtx: SlotRenderContext<State, Api, SlotPropsOf<Slots[S]>> = {
        id: instanceId,
        key: partKey,
        props,
        state: snapshot,
        api,
      };

      const isPresent = slotDef.present ? slotDef.present(snapshot, renderCtx) : true;
      const computedPartState = slotDef.state
        ? slotDef.state(snapshot, renderCtx)
        : (EMPTY_SLOT_PROPS as unknown as SlotPartStateOf<Slots[S]>);
      const computedAttrs: AttrMap = slotDef.attrs
        ? slotDef.attrs(snapshot, renderCtx)
        : EMPTY_ATTRS;

      if (isPresent && slotDef.role !== undefined && currentOptions.strict !== false) {
        const audit = auditRoleAttributes(slotDef.role, computedAttrs);
        if (audit.notAllowed.length > 0 || audit.missing.length > 0) {
          const issues: string[] = [];
          if (audit.notAllowed.length > 0) {
            issues.push(`disallowed [${audit.notAllowed.join(', ')}]`);
          }
          if (audit.missing.length > 0) {
            issues.push(`missing required [${audit.missing.join(', ')}]`);
          }
          throw new Error(
            `[${definition.name}] slot "${slotName}" (role "${slotDef.role}") failed ARIA audit: ${issues.join('; ')}`,
          );
        }
      }

      const rawFocus =
        typeof slotDef.focus === 'function' ? slotDef.focus(snapshot, renderCtx) : slotDef.focus;
      const resolvedFocusMode: FocusMode | undefined =
        typeof rawFocus === 'string' ? rawFocus : undefined;

      const resolvedKeys: readonly HandledKey[] =
        typeof slotDef.keys === 'function'
          ? slotDef.keys(snapshot)
          : Array.isArray(slotDef.keys)
            ? slotDef.keys
            : EMPTY_HANDLED_KEYS;

      const pressFn = typeof slotDef.press === 'function' ? slotDef.press : undefined;
      const onHandlers = slotDef.on;
      const hasInteractiveCallbacks =
        isPresent && (pressFn !== undefined || onHandlers !== undefined);

      if (!hasInteractiveCallbacks) {
        return {
          component: definition.name,
          instanceId,
          slot: slotName,
          dataSlot: computedSlotNames[slotName] ?? `${definition.name}-${slotName}`,
          key: partKey,
          role: slotDef.role,
          present: isPresent,
          focusMode: resolvedFocusMode,
          handledKeys: resolvedKeys,
          attrs: computedAttrs,
          state: computedPartState,
          props,
          hasPress: pressFn !== undefined,
          press: NOOP_PRESS,
          onKeyDown: undefined,
          onKeyUp: undefined,
          onPointerDown: undefined,
          onPointerUp: undefined,
          onPointerMove: undefined,
          onHoverChange: undefined,
          onWheel: undefined,
          onFocus: undefined,
          onBlur: undefined,
        };
      }

      const makeEventCtx = (): SlotEventContext<State, Api, SlotPropsOf<Slots[S]>> => ({
        id: instanceId,
        key: partKey,
        props: (registeredParts.get(mapKey)?.props ?? props) as SlotPropsOf<Slots[S]>,
        state: store.get(),
        api,
        store,
      });

      return {
        component: definition.name,
        instanceId,
        slot: slotName,
        dataSlot: computedSlotNames[slotName] ?? `${definition.name}-${slotName}`,
        key: partKey,
        role: slotDef.role,
        present: isPresent,
        focusMode: resolvedFocusMode,
        handledKeys: resolvedKeys,
        attrs: computedAttrs,
        state: computedPartState,
        props,
        hasPress: pressFn !== undefined,
        press:
          pressFn !== undefined
            ? (event?: KitPressEvent) => {
                pressFn(makeEventCtx(), event);
              }
            : NOOP_PRESS,
        onKeyDown: onHandlers?.keyDown
          ? (ev: KitKeyEvent) => onHandlers.keyDown?.(ev, makeEventCtx())
          : undefined,
        onKeyUp: onHandlers?.keyUp
          ? (ev: KitKeyEvent) => onHandlers.keyUp?.(ev, makeEventCtx())
          : undefined,
        onPointerDown: onHandlers?.pointerDown
          ? (ev: KitPointerEvent) => onHandlers.pointerDown?.(ev, makeEventCtx())
          : undefined,
        onPointerUp: onHandlers?.pointerUp
          ? (ev: KitPointerEvent) => onHandlers.pointerUp?.(ev, makeEventCtx())
          : undefined,
        onPointerMove: onHandlers?.pointerMove
          ? (ev: KitPointerEvent) => onHandlers.pointerMove?.(ev, makeEventCtx())
          : undefined,
        onHoverChange: onHandlers?.hoverChange
          ? (hovered: boolean) => onHandlers.hoverChange?.(hovered, makeEventCtx())
          : undefined,
        onWheel: onHandlers?.wheel
          ? (ev: KitWheelEvent) => onHandlers.wheel?.(ev, makeEventCtx())
          : undefined,
        onFocus: onHandlers?.focus ? () => onHandlers.focus?.(makeEventCtx()) : undefined,
        onBlur: onHandlers?.blur ? () => onHandlers.blur?.(makeEventCtx()) : undefined,
      };
    };

    return {
      name: definition.name,
      id: instanceId,
      store,
      api,
      getState: store.get,
      getOptions: () => currentOptions,
      setOptions: (nextOptions: Options) => {
        const previousOptions = currentOptions;
        currentOptions =
          nextOptions.id === instanceId ? nextOptions : { ...nextOptions, id: instanceId };
        if (currentOptions.strict !== false) {
          validateControlledTransition(
            definition.name,
            instanceId,
            controlledCandidates,
            previousOptions,
            currentOptions,
          );
        }
        if (
          (previousOptions as { controller?: unknown }).controller !==
          (currentOptions as { controller?: unknown }).controller
        ) {
          controllerCleanup?.();
          controllerCleanup = bindControllerOption(currentOptions, api);
        }
        for (const listener of optionListeners) {
          listener(currentOptions);
        }
        if (definition.sync) {
          const synced = definition.sync(currentOptions, store.get());
          store.set(synced);
        }
      },
      subscribe: (listener: (nextState: State) => void) =>
        store.subscribe((nextState) => listener(nextState)),
      part: evaluatePart,
      beginRenderPass: () => {
        registeredParts.clear();
        renderOrderSeq = 0;
      },
      destroy: () => {
        if (destroyed) return;
        destroyed = true;
        controllerCleanup?.();
        controllerCleanup = null;
        for (const cleanup of destroyCallbacks) {
          cleanup();
        }
        registeredParts.clear();
      },
    };
  };

  return Object.assign(instantiate, {
    create: instantiate,
    definitionName: definition.name,
    optionsSchema: (definition.options ?? {}) as Readonly<Record<string, PropSpec>>,
    slots: builtSlots,
    slotNames: computedSlotNames as Readonly<Record<keyof Slots & string, string>>,
  });
}

function resolvePartKey(props: Readonly<Record<string, unknown>>): string {
  if (typeof props.id === 'string' && props.id.length > 0) {
    return props.id;
  }
  if (props.value !== undefined && props.value !== null) {
    return String(props.value);
  }
  return '';
}

function bindControllerOption<Api extends object>(options: object, api: Api): (() => void) | null {
  const candidate = (options as { controller?: unknown }).controller;
  if (
    typeof candidate === 'object' &&
    candidate !== null &&
    'attach' in candidate &&
    typeof (candidate as ControllerHandle<Api>).attach === 'function'
  ) {
    return (candidate as ControllerHandle<Api>).attach(api);
  }
  return null;
}

function validateControlledOptions(
  componentName: string,
  instanceId: string,
  controlledKeys: readonly string[],
  options: object,
): void {
  const rec = options as Record<string, unknown>;
  for (const key of controlledKeys) {
    const defaultKey = `default${key.charAt(0).toUpperCase()}${key.slice(1)}`;
    if (rec[key] !== undefined && rec[defaultKey] !== undefined) {
      throw new Error(
        `[${componentName}#${instanceId}] cannot specify both controlled "${key}" and uncontrolled "${defaultKey}"`,
      );
    }
  }
}

function validateControlledTransition(
  componentName: string,
  instanceId: string,
  controlledKeys: readonly string[],
  prev: object,
  next: object,
): void {
  const prevRec = prev as Record<string, unknown>;
  const nextRec = next as Record<string, unknown>;
  for (const key of controlledKeys) {
    const wasControlled = prevRec[key] !== undefined;
    const nowControlled = nextRec[key] !== undefined;
    if (wasControlled !== nowControlled && !sameStateValue(prevRec[key], nextRec[key])) {
      throw new Error(
        `[${componentName}#${instanceId}] "${key}" switched between controlled and uncontrolled across updates`,
      );
    }
  }
}
