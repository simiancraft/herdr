/**
 * `definePrimitive`: registers a headless UI component's options schema, state,
 * controlled-prop sync, behavior-backed API, and typed slots with compile-time
 * role, focus, press, key-handler, and ARIA state enforcement.
 *
 * Renders nothing and imports zero host modules.
 */

import {
  type AriaOfRole,
  auditRoleAttributes,
  type FocusableRole,
  type FocusMode,
  findUnmetSlotNeeds,
  type HandledKey,
  type KeyedRole,
  type KitRole,
  type NamelessRole,
  type PressableRole,
  type RequiredAriaOfRole,
  type RoleAriaAttribute,
  type Unneeded,
} from './roles.ts';
import {
  type ChangeSource,
  type ControllerHandle,
  createStore,
  type Store,
  sameStateValue,
} from './store.ts';

type PropKind =
  'string' | 'number' | 'boolean' | 'list' | 'value' | 'callback' | 'action' | 'id' | 'key';

type PropSpec =
  | PropKind
  | {
      readonly kind: PropKind;
      readonly from?: string | undefined;
      readonly required?: boolean | undefined;
    };

type PropSchema<Props extends object> = {
  readonly [Key in Exclude<keyof Props, 'id'> & string]: PropSpec;
} & { readonly id?: PropSpec | undefined };

export interface BaseSlotProps {
  readonly id?: string | undefined;
}

export interface PrimitiveBaseOptions {
  readonly id?: string | undefined;
  readonly strict?: boolean | undefined;
}

export interface KitModifiers {
  readonly shift: boolean;
  readonly control: boolean;
  readonly alt: boolean;
  readonly platform: boolean;
}

export interface KitPressEvent {
  readonly source: ChangeSource;
  readonly clickCount?: number | undefined;
  readonly modifiers?: KitModifiers | undefined;
  readonly stopPropagation?: (() => void) | undefined;
}

export interface KitKeyEvent {
  readonly key: string;
  readonly keystroke: string;
  readonly keyChar?: string | undefined;
  readonly isHeld: boolean;
  readonly modifiers: KitModifiers;
  readonly stopPropagation: () => void;
  readonly isPropagationStopped: () => boolean;
}

export interface KitPointerEvent {
  readonly button?: 'left' | 'right' | 'middle' | 'back' | 'forward' | undefined;
  readonly clickCount?: number | undefined;
  readonly x: number;
  readonly y: number;
  readonly localX?: number | undefined;
  readonly localY?: number | undefined;
  readonly modifiers: KitModifiers;
  readonly stopPropagation: () => void;
}

export interface KitWheelEvent {
  readonly deltaX: number;
  readonly deltaY: number;
  readonly x: number;
  readonly y: number;
  readonly modifiers: KitModifiers;
  readonly stopPropagation: () => void;
}

export type AttrMap = Readonly<Record<string, string | undefined>>;

interface GlobalAriaAttrs {
  readonly id?: string | undefined;
  readonly tabindex?: string | undefined;
  readonly 'aria-busy'?: 'true' | 'false' | undefined;
  readonly 'aria-controls'?: string | undefined;
  readonly 'aria-current'?:
    | 'page'
    | 'step'
    | 'location'
    | 'date'
    | 'time'
    | 'true'
    | 'false'
    | undefined;
  readonly 'aria-describedby'?: string | undefined;
  readonly 'aria-disabled'?: 'true' | 'false' | undefined;
  readonly 'aria-errormessage'?: string | undefined;
  readonly 'aria-haspopup'?:
    | 'true'
    | 'false'
    | 'menu'
    | 'listbox'
    | 'tree'
    | 'grid'
    | 'dialog'
    | undefined;
  readonly 'aria-hidden'?: 'true' | 'false' | undefined;
  readonly 'aria-invalid'?: 'true' | 'false' | 'grammar' | 'spelling' | undefined;
  readonly 'aria-keyshortcuts'?: string | undefined;
  readonly 'aria-live'?: 'off' | 'polite' | 'assertive' | undefined;
  readonly [dataAttr: `data-${string}`]: string | undefined;
}

interface NamingAriaAttrs {
  readonly 'aria-label'?: string | undefined;
  readonly 'aria-labelledby'?: string | undefined;
}

interface ForbiddenNamingAriaAttrs {
  readonly 'aria-label'?: never;
  readonly 'aria-labelledby'?: never;
}

type RoleProfile<R extends KitRole> = [
  R extends FocusableRole ? 1 : 0,
  R extends PressableRole ? 1 : 0,
  R extends KeyedRole ? 1 : 0,
  R extends NamelessRole ? 1 : 0,
  AriaOfRole<R>,
  RequiredAriaOfRole<R>,
];

type ProfileTuple = [0 | 1, 0 | 1, 0 | 1, 0 | 1, RoleAriaAttribute, RoleAriaAttribute];

type SameType<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

type RolesMatchingProfile<P extends ProfileTuple> = {
  [R in KitRole]: SameType<RoleProfile<R>, P> extends true ? R : never;
}[KitRole];

type RoleSpecificAttrs<P extends ProfileTuple> = GlobalAriaAttrs &
  (P[3] extends 1 ? ForbiddenNamingAriaAttrs : NamingAriaAttrs) & {
    readonly [K in P[4]]?: string | undefined;
  } & {
    readonly [K in Exclude<RoleAriaAttribute, P[4]>]?: never;
  };

interface SlotRenderContext<State extends object, Api, Props extends object> {
  readonly id: string;
  readonly key: string;
  readonly props: Props;
  readonly state: State;
  readonly api: Api;
}

interface SlotEventContext<State extends object, Api, Props extends object>
  extends SlotRenderContext<State, Api, Props> {
  readonly store: Store<State>;
}

interface SlotEventHandlers<State extends object, Api, Props extends object> {
  readonly keyDown?:
    | ((event: KitKeyEvent, ctx: SlotEventContext<State, Api, Props>) => void)
    | undefined;
  readonly keyUp?:
    | ((event: KitKeyEvent, ctx: SlotEventContext<State, Api, Props>) => void)
    | undefined;
  readonly pointerDown?:
    | ((event: KitPointerEvent, ctx: SlotEventContext<State, Api, Props>) => void)
    | undefined;
  readonly pointerUp?:
    | ((event: KitPointerEvent, ctx: SlotEventContext<State, Api, Props>) => void)
    | undefined;
  readonly pointerMove?:
    | ((event: KitPointerEvent, ctx: SlotEventContext<State, Api, Props>) => void)
    | undefined;
  readonly hoverChange?:
    | ((hovered: boolean, ctx: SlotEventContext<State, Api, Props>) => void)
    | undefined;
  readonly wheel?:
    | ((event: KitWheelEvent, ctx: SlotEventContext<State, Api, Props>) => void)
    | undefined;
  readonly focus?: ((ctx: SlotEventContext<State, Api, Props>) => void) | undefined;
  readonly blur?: ((ctx: SlotEventContext<State, Api, Props>) => void) | undefined;
}

interface SlotEventHandlersWithKeyDown<State extends object, Api, Props extends object>
  extends SlotEventHandlers<State, Api, Props> {
  readonly keyDown: (event: KitKeyEvent, ctx: SlotEventContext<State, Api, Props>) => void;
}

type KeyListDeclaration<State extends object> =
  readonly HandledKey[] | ((state: State) => readonly HandledKey[]);

type FocusDeclaration<State extends object, Api, Props extends object> =
  | FocusMode
  | Unneeded
  | ((state: State, ctx: SlotRenderContext<State, Api, Props>) => FocusMode | Unneeded);

type PressDeclaration<State extends object, Api, Props extends object> =
  ((ctx: SlotEventContext<State, Api, Props>, event?: KitPressEvent) => void) | Unneeded;

type FocusNeed<
  P extends ProfileTuple,
  State extends object,
  Api,
  Props extends object,
> = P[0] extends 1
  ? { readonly focus: FocusDeclaration<State, Api, Props> }
  : { readonly focus?: FocusDeclaration<State, Api, Props> | undefined };

type PressNeed<
  P extends ProfileTuple,
  State extends object,
  Api,
  Props extends object,
> = P[1] extends 1
  ? { readonly press: PressDeclaration<State, Api, Props> }
  : { readonly press?: PressDeclaration<State, Api, Props> | undefined };

type KeyNeed<
  P extends ProfileTuple,
  State extends object,
  Api,
  Props extends object,
> = P[2] extends 1
  ?
      | {
          readonly keys: Unneeded;
          readonly on?: SlotEventHandlers<State, Api, Props> | undefined;
        }
      | {
          readonly keys: KeyListDeclaration<State>;
          readonly on: SlotEventHandlersWithKeyDown<State, Api, Props>;
        }
  :
      | {
          readonly keys?: Unneeded | undefined;
          readonly on?: SlotEventHandlers<State, Api, Props> | undefined;
        }
      | {
          readonly keys: KeyListDeclaration<State>;
          readonly on: SlotEventHandlersWithKeyDown<State, Api, Props>;
        };

type AttrsNeed<P extends ProfileTuple, State extends object, Api, Props extends object> = [
  P[5],
] extends [never]
  ? {
      readonly attrs?:
        | ((state: State, ctx: SlotRenderContext<State, Api, Props>) => RoleSpecificAttrs<P>)
        | undefined;
    }
  : {
      readonly attrs: (
        state: State,
        ctx: SlotRenderContext<State, Api, Props>,
      ) => RoleSpecificAttrs<P> & { readonly [K in P[5]]: string };
    };

type RoleMember<P extends ProfileTuple, State extends object, Api, Props extends object> = {
  readonly role: RolesMatchingProfile<P>;
} & FocusNeed<P, State, Api, Props> &
  PressNeed<P, State, Api, Props> &
  KeyNeed<P, State, Api, Props> &
  AttrsNeed<P, State, Api, Props>;

type UnroledMember<State extends object, Api, Props extends object> = {
  readonly role?: undefined;
  readonly focus?: FocusDeclaration<State, Api, Props> | undefined;
  readonly press?: PressDeclaration<State, Api, Props> | undefined;
  readonly attrs?:
    | ((
        state: State,
        ctx: SlotRenderContext<State, Api, Props>,
      ) => GlobalAriaAttrs & NamingAriaAttrs & Readonly<Record<string, string | undefined>>)
    | undefined;
} & (
  | {
      readonly keys?: Unneeded | undefined;
      readonly on?: SlotEventHandlers<State, Api, Props> | undefined;
    }
  | {
      readonly keys: KeyListDeclaration<State>;
      readonly on: SlotEventHandlersWithKeyDown<State, Api, Props>;
    }
);

type RoleConstraint<State extends object, Api, Props extends object> =
  | UnroledMember<State, Api, Props>
  | { [R in KitRole]: RoleMember<RoleProfile<R>, State, Api, Props> }[KitRole];

type SlotPropsSchemaConstraint<Props extends object> = [Exclude<keyof Props, 'id'>] extends [never]
  ? { readonly props?: PropSchema<Props> | undefined }
  : { readonly props: PropSchema<Props> };

interface SlotCommonFields<
  State extends object,
  Api,
  Props extends object,
  PartState extends object,
> {
  readonly present?:
    | ((state: State, ctx: SlotRenderContext<State, Api, Props>) => boolean)
    | undefined;
  readonly state?:
    | ((state: State, ctx: SlotRenderContext<State, Api, Props>) => PartState)
    | undefined;
}

export interface SlotDescriptor<Props = unknown, PartState = object> {
  readonly role?: KitRole | undefined;
  readonly props?: Readonly<Record<string, PropSpec>> | undefined;
  readonly __slotTypes?:
    | {
        readonly props: Props;
        readonly partState: PartState;
      }
    | undefined;
}

interface InternalSlotRuntime<
  State extends object = Record<string, unknown>,
  Api = unknown,
  Props extends object = BaseSlotProps,
  PartState extends object = Record<string, unknown>,
> {
  readonly role?: KitRole | undefined;
  readonly props?: Readonly<Record<string, PropSpec>> | undefined;
  readonly focus?: FocusDeclaration<State, Api, Props> | undefined;
  readonly press?: PressDeclaration<State, Api, Props> | undefined;
  readonly keys?: KeyListDeclaration<State> | Unneeded | undefined;
  readonly present?:
    | ((state: State, ctx: SlotRenderContext<State, Api, Props>) => boolean)
    | undefined;
  readonly state?:
    | ((state: State, ctx: SlotRenderContext<State, Api, Props>) => PartState)
    | undefined;
  readonly attrs?:
    | ((state: State, ctx: SlotRenderContext<State, Api, Props>) => AttrMap)
    | undefined;
  readonly on?: SlotEventHandlers<State, Api, Props> | undefined;
}

type SlotFactory<State extends object, Api> = <
  Props extends object = BaseSlotProps,
  PartState extends object = Record<string, never>,
>(
  definition: SlotCommonFields<State, Api, Props & BaseSlotProps, PartState> &
    SlotPropsSchemaConstraint<Props & BaseSlotProps> &
    RoleConstraint<State, Api, Props & BaseSlotProps>,
) => SlotDescriptor<NoInfer<Props> & BaseSlotProps, NoInfer<PartState>>;

type SlotPropsOf<Slot> =
  Slot extends SlotDescriptor<infer Props, infer _P>
    ? Props extends object
      ? Props
      : BaseSlotProps
    : BaseSlotProps;

type SlotPartStateOf<Slot> =
  Slot extends SlotDescriptor<infer _Props, infer PartState>
    ? PartState extends object
      ? PartState
      : Record<string, never>
    : Record<string, never>;

interface RegisteredPartRecord<Props extends object = BaseSlotProps> {
  readonly slot: string;
  readonly key: string;
  props: Props;
  order: number;
}

export interface PrimitiveContext<
  Options extends object,
  State extends object,
  SlotKey extends string = string,
> {
  readonly id: string;
  readonly name: string;
  readonly store: Store<State>;
  readonly options: () => Options;
  readonly isControlled: (key: keyof State & string) => boolean;
  readonly onOptions: (listener: (nextOptions: Options) => void) => void;
  readonly onDestroy: (cleanup: () => void) => void;
  readonly partsOf: (slotName: SlotKey) => readonly RegisteredPartRecord[];
  readonly partProps: <P extends object = BaseSlotProps>(
    slotName: SlotKey,
    key?: string,
  ) => P | undefined;
}

interface AgentActionSurface<State extends object> {
  readonly actions?: readonly string[] | undefined;
  readonly shown?: ((state: NoInfer<State>) => boolean) | undefined;
  readonly secret?: boolean | undefined;
}

export interface EvaluatedPart<
  PartState extends object = Record<string, unknown>,
  Props extends object = BaseSlotProps,
> {
  readonly component: string;
  readonly instanceId: string;
  readonly slot: string;
  readonly dataSlot: string;
  readonly key: string;
  readonly role: KitRole | undefined;
  readonly present: boolean;
  readonly focusMode: FocusMode | undefined;
  readonly handledKeys: readonly HandledKey[];
  readonly attrs: AttrMap;
  readonly state: PartState;
  readonly props: Props;
  readonly hasPress: boolean;
  readonly press: (event?: KitPressEvent) => void;
  readonly onKeyDown: ((event: KitKeyEvent) => void) | undefined;
  readonly onKeyUp: ((event: KitKeyEvent) => void) | undefined;
  readonly onPointerDown: ((event: KitPointerEvent) => void) | undefined;
  readonly onPointerUp: ((event: KitPointerEvent) => void) | undefined;
  readonly onPointerMove: ((event: KitPointerEvent) => void) | undefined;
  readonly onHoverChange: ((hovered: boolean) => void) | undefined;
  readonly onWheel: ((event: KitWheelEvent) => void) | undefined;
  readonly onFocus: (() => void) | undefined;
  readonly onBlur: (() => void) | undefined;
}

export interface PrimitiveInstance<
  Options extends object = Record<string, unknown>,
  State extends object = Record<string, unknown>,
  Api = unknown,
  Slots extends Record<string, SlotDescriptor> = Record<string, SlotDescriptor>,
> {
  readonly name: string;
  readonly id: string;
  readonly store: Store<State>;
  readonly api: Api;
  readonly getState: () => State;
  readonly getOptions: () => Options;
  readonly setOptions: (nextOptions: Options) => void;
  readonly subscribe: (listener: (state: State) => void) => () => void;
  readonly part: <S extends keyof Slots & string>(
    slotName: S,
    props?: SlotPropsOf<Slots[S]>,
  ) => EvaluatedPart<SlotPartStateOf<Slots[S]>, SlotPropsOf<Slots[S]>>;
  readonly beginRenderPass: () => void;
  readonly destroy: () => void;
}

type OwnOptionKeys<Options extends object> = Omit<Options, keyof PrimitiveBaseOptions>;

type OptionsSchemaRequirement<Options extends object> = [keyof OwnOptionKeys<Options>] extends [
  never,
]
  ? { readonly options?: PropSchema<OwnOptionKeys<Options>> | undefined }
  : { readonly options: PropSchema<OwnOptionKeys<Options>> };

type PrimitiveDefinitionInput<
  Options extends object,
  State extends object,
  Api extends object,
  Slots extends Record<string, SlotDescriptor>,
> = {
  readonly name: string;
  readonly state: (options: Options) => State;
  readonly controlled?: readonly (keyof State & string)[] | undefined;
  readonly sync?: ((options: Options, current: State) => Partial<State>) | undefined;
  readonly api: (context: PrimitiveContext<Options, State, string>) => Api;
  readonly slots: (slot: SlotFactory<State, Api>) => Slots;
  readonly agent?: AgentActionSurface<State> | undefined;
} & OptionsSchemaRequirement<Options>;

export interface DefinedPrimitive<
  Options extends object,
  State extends object,
  Api extends object,
  Slots extends Record<string, SlotDescriptor>,
> {
  (options: Options): PrimitiveInstance<Options, State, Api, Slots>;
  readonly create: (options: Options) => PrimitiveInstance<Options, State, Api, Slots>;
  readonly definitionName: string;
  readonly optionsSchema: Readonly<Record<string, PropSpec>>;
  readonly slots: Slots;
  readonly slotNames: Readonly<Record<keyof Slots & string, string>>;
}

const DEFAULT_CONTROLLED_KEYS = ['open', 'value', 'checked'] as const;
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
        const found = registeredParts.get(`${slotName}:${key}`);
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

      const props = (rawProps ?? ({} as SlotPropsOf<Slots[S]>)) as SlotPropsOf<Slots[S]>;
      const partKey = resolvePartKey(props as Record<string, unknown>);
      const mapKey = `${slotName}:${partKey}`;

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
        : ({} as SlotPartStateOf<Slots[S]>);
      const computedAttrs: AttrMap = slotDef.attrs ? slotDef.attrs(snapshot, renderCtx) : {};

      if (slotDef.role !== undefined && currentOptions.strict !== false) {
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
            : [];

      const makeEventCtx = (): SlotEventContext<State, Api, SlotPropsOf<Slots[S]>> => ({
        id: instanceId,
        key: partKey,
        props: (registeredParts.get(mapKey)?.props ?? props) as SlotPropsOf<Slots[S]>,
        state: store.get(),
        api,
        store,
      });

      const pressFn = typeof slotDef.press === 'function' ? slotDef.press : undefined;
      const onHandlers = slotDef.on;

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
        press: (event?: KitPressEvent) => {
          pressFn?.(makeEventCtx(), event);
        },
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
        currentOptions = { ...nextOptions, id: instanceId };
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
