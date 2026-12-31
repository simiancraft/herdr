/**
 * Type-level schema, role-profile constraints, event payloads, and slot/instance
 * contracts for `definePrimitive`.
 *
 * Pure TypeScript with zero host imports.
 */

import type {
  AriaOfRole,
  FocusableRole,
  FocusMode,
  HandledKey,
  KeyedRole,
  KitRole,
  NamelessRole,
  PressableRole,
  RequiredAriaOfRole,
  RoleAriaAttribute,
  Unneeded,
} from './roles.ts';
import type { ChangeSource, Store } from './store.ts';

type PropKind =
  'string' | 'number' | 'boolean' | 'list' | 'value' | 'callback' | 'action' | 'id' | 'key';

export type PropSpec =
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
  /** The host's context of this press, for a caller that has to answer it. */
  readonly context?: unknown;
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
  readonly localX?: number | undefined;
  readonly localY?: number | undefined;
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

export interface SlotRenderContext<State extends object, Api, Props extends object> {
  readonly id: string;
  readonly key: string;
  readonly props: Props;
  readonly state: State;
  readonly api: Api;
}

export interface SlotEventContext<State extends object, Api, Props extends object>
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

export interface InternalSlotRuntime<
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

export type SlotFactory<State extends object, Api> = <
  Props extends object = BaseSlotProps,
  PartState extends object = Record<string, never>,
>(
  definition: SlotCommonFields<State, Api, Props & BaseSlotProps, PartState> &
    SlotPropsSchemaConstraint<Props & BaseSlotProps> &
    RoleConstraint<State, Api, Props & BaseSlotProps>,
) => SlotDescriptor<NoInfer<Props> & BaseSlotProps, NoInfer<PartState>>;

export type SlotPropsOf<Slot> =
  Slot extends SlotDescriptor<infer Props, infer _P>
    ? Props extends object
      ? Props
      : BaseSlotProps
    : BaseSlotProps;

export type SlotPartStateOf<Slot> =
  Slot extends SlotDescriptor<infer _Props, infer PartState>
    ? PartState extends object
      ? PartState
      : Record<string, never>
    : Record<string, never>;

export interface RegisteredPartRecord<Props extends object = BaseSlotProps> {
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

export type PrimitiveDefinitionInput<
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
