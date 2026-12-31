/**
 * Headless `toolbar` primitive and GPUI adapter renderer.
 *
 * Implements `role="toolbar"` with `createRovingFocus` horizontal or vertical
 * arrow navigation across mixed action and toggle controls grouped by 1 px
 * rule separators. Supports skipped disabled items and `focusableWhenDisabled`
 * items, and restricts hover and press tinting strictly to interactive children.
 */

import { div, type NativeElement, svg } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import type { PressActionDetails } from '../../behaviors/press.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

type ToolbarOrientation = 'horizontal' | 'vertical';
type ToolbarItemKind = 'action' | 'toggle';
export type ToolbarChangeReason = 'item-press' | 'imperative';

export interface ToolbarGroupSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly label?: string | undefined;
}

export interface ToolbarSeparatorSlotProps extends BaseSlotProps {
  readonly id: string;
}

export interface ToolbarItemSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly kind?: ToolbarItemKind | undefined;
  readonly ariaLabel?: string | undefined;
  readonly hasIcon?: boolean | undefined;
  readonly hasLabel?: boolean | undefined;
  readonly pressed?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly focusableWhenDisabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly onPress?: ((details: PressActionDetails) => unknown) | undefined;
}

export interface ToolbarRootPartState {
  readonly orientation: ToolbarOrientation;
  readonly disabled: boolean;
}

export interface ToolbarItemPartState {
  readonly kind: ToolbarItemKind;
  readonly selected: boolean;
  readonly pressed: boolean;
  readonly focused: boolean;
  readonly disabled: boolean;
  readonly focusableWhenDisabled: boolean;
  readonly pending: boolean;
  readonly iconOnly: boolean;
}

interface ToolbarStoreState {
  readonly orientation: ToolbarOrientation;
  readonly loop: boolean;
  readonly disabled: boolean;
  readonly ariaLabel: string;
  readonly pressedIds: readonly string[];
  readonly focusedKey: string | null;
}

export interface ToolbarApi {
  readonly roving: RovingFocusBehavior<ToolbarStoreState, ToolbarItemSlotProps>;
  readonly getPressedIds: () => readonly string[];
  readonly isPressed: (itemId: string) => boolean;
  readonly setPressed: (
    itemId: string,
    next: boolean,
    details?: ChangeDispatchOptions<ToolbarChangeReason>,
  ) => boolean;
  readonly togglePressed: (
    itemId: string,
    details?: ChangeDispatchOptions<ToolbarChangeReason>,
  ) => boolean;
  readonly activate: (itemId: string, details?: PressActionDetails) => boolean;
  readonly focus: (itemId?: string) => string | null;
}

export type ToolbarController = ControllerHandle<ToolbarApi>;

interface ToolbarItemInput {
  readonly id: string;
  readonly kind?: ToolbarItemKind | undefined;
  readonly label?: string | undefined;
  readonly icon?: string | undefined;
  readonly iconText?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly pressed?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly focusableWhenDisabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tone?: KitTone | undefined;
  readonly onPress?: ((details: PressActionDetails) => unknown) | undefined;
}

interface ToolbarGroupInput {
  readonly id: string;
  readonly label?: string | undefined;
  readonly items: readonly ToolbarItemInput[];
}

export interface ToolbarOptions extends PrimitiveBaseOptions {
  readonly orientation?: ToolbarOrientation | undefined;
  readonly loop?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly pressedIds?: readonly string[] | undefined;
  readonly defaultPressedIds?: readonly string[] | undefined;
  readonly onPressedIdsChange?:
    | ((pressedIds: readonly string[], details: ChangeDetails<ToolbarChangeReason>) => void)
    | undefined;
  readonly onItemPress?: ((itemId: string, details: PressActionDetails) => void) | undefined;
  readonly controller?: ToolbarController | undefined;
}

export interface ToolbarRenderOptions extends Omit<ToolbarOptions, 'id'> {
  readonly id: string;
  readonly groups: readonly ToolbarGroupInput[];
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly instance?: ToolbarPrimitiveInstance | undefined;
}

const ITEM_PROPS_SCHEMA = {
  id: 'string',
  kind: 'string',
  ariaLabel: 'string',
  hasIcon: 'boolean',
  hasLabel: 'boolean',
  pressed: 'boolean',
  disabled: 'boolean',
  focusableWhenDisabled: 'boolean',
  pending: 'boolean',
  onPress: 'action',
} as const;

export const toolbarPrimitive = definePrimitive({
  name: 'toolbar',
  options: {
    orientation: 'string',
    loop: 'boolean',
    disabled: 'boolean',
    ariaLabel: 'string',
    pressedIds: 'list',
    defaultPressedIds: 'list',
    onPressedIdsChange: 'callback',
    onItemPress: 'callback',
    controller: 'value',
  },
  state: (options: ToolbarOptions): ToolbarStoreState => ({
    ...syncToolbarFlags(options),
    pressedIds: [...(options.pressedIds ?? options.defaultPressedIds ?? [])],
    focusedKey: null,
  }),
  controlled: ['pressedIds'],
  sync: (options: ToolbarOptions, prev: ToolbarStoreState): Partial<ToolbarStoreState> => ({
    ...syncToolbarFlags(options),
    pressedIds: options.pressedIds !== undefined ? [...options.pressedIds] : prev.pressedIds,
  }),
  api: (context): ToolbarApi => {
    const change = createChange(context);
    const roving = createRovingFocus<ToolbarOptions, ToolbarStoreState, ToolbarItemSlotProps>(
      context,
      {
        slot: 'item',
        stateKey: 'focusedKey',
        tabStopMode: 'roving',
        orientation: () => context.store.get().orientation,
        loop: () => context.store.get().loop,
        disabled: ({ props }) => isRovingSkipped(context.store.get(), props),
        focusable: ({ props }) => !isRovingSkipped(context.store.get(), props),
        preferred: ({ key, props }) => isItemPressed(context.store.get(), key, props),
      },
    );

    const setPressed = (
      itemId: string,
      next: boolean,
      details?: ChangeDispatchOptions<ToolbarChangeReason>,
    ): boolean => {
      const current = change.latest('pressedIds');
      if (current.includes(itemId) === next) return false;
      const updated = next ? [...current, itemId] : current.filter((id) => id !== itemId);
      return change('pressedIds', updated, details);
    };
    const togglePressed = (
      itemId: string,
      details?: ChangeDispatchOptions<ToolbarChangeReason>,
    ): boolean => setPressed(itemId, !change.latest('pressedIds').includes(itemId), details);

    const activate = (itemId: string, details?: PressActionDetails): boolean => {
      const props = context.partProps<ToolbarItemSlotProps>('item', itemId);
      const s = context.store.get();
      if (s.disabled || props?.disabled === true || props?.pending === true) return false;
      const pressDetails: PressActionDetails = details ?? { source: 'programmatic', clickCount: 1 };
      if (props?.kind === 'toggle' && props.pressed === undefined) {
        togglePressed(itemId, { reason: 'item-press', source: pressDetails.source });
      }
      props?.onPress?.(pressDetails);
      context.options().onItemPress?.(itemId, pressDetails);
      return true;
    };

    return {
      roving,
      getPressedIds: () => change.latest('pressedIds'),
      isPressed: (itemId: string) => change.latest('pressedIds').includes(itemId),
      setPressed,
      togglePressed,
      activate,
      focus: (itemId?: string) => roving.focus(itemId),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, ToolbarRootPartState>({
      role: 'toolbar',
      keys: {
        none: 'Arrow keys, Home, and End are handled by roving item buttons across groups.',
      },
      state: (s) => ({ orientation: s.orientation, disabled: s.disabled }),
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        'aria-orientation': s.orientation,
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        'data-orientation': s.orientation,
      }),
    }),
    group: slot<ToolbarGroupSlotProps, ToolbarRootPartState>({
      role: 'group',
      props: { id: 'string', label: 'string' },
      state: (s) => ({ orientation: s.orientation, disabled: s.disabled }),
      attrs: (_s, { props }) => (props.label !== undefined ? { 'aria-label': props.label } : {}),
    }),
    separator: slot<ToolbarSeparatorSlotProps, ToolbarRootPartState>({
      role: 'separator',
      props: { id: 'string' },
      state: (s) => ({ orientation: s.orientation, disabled: s.disabled }),
      attrs: (s) => ({
        'aria-orientation': s.orientation === 'horizontal' ? 'vertical' : 'horizontal',
      }),
    }),
    item: slot<ToolbarItemSlotProps, ToolbarItemPartState>({
      role: 'button',
      focus: 'roving',
      props: ITEM_PROPS_SCHEMA,
      keys: (s) =>
        s.orientation === 'vertical'
          ? ['ArrowUp', 'ArrowDown', 'Home', 'End']
          : ['ArrowLeft', 'ArrowRight', 'Home', 'End'],
      state: projectItemState,
      attrs: (s, { key, props, api }) => {
        const disabled = s.disabled || props.disabled === true;
        const pressed = isItemPressed(s, key, props);
        const isToggle = props.kind === 'toggle';
        return {
          tabindex: String(api.roving.tabIndexFor(s, key, isRovingSkipped(s, props))),
          ...(props.ariaLabel !== undefined ? { 'aria-label': props.ariaLabel } : {}),
          ...(isToggle ? { 'aria-pressed': pressed ? 'true' : 'false' } : {}),
          ...(props.pending === true ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
          ...(props.pending === true || (disabled && props.focusableWhenDisabled === true)
            ? { 'aria-disabled': 'true' }
            : {}),
          ...(disabled ? { 'data-disabled': '' } : {}),
          ...(isToggle && pressed ? { 'data-selected': '' } : {}),
          ...(props.hasLabel !== true ? { 'data-icon-only': '' } : {}),
          'data-kind': props.kind ?? 'action',
        };
      },
      press: ({ key, api }, event) => {
        api.activate(key, {
          source: event?.source ?? 'pointer',
          clickCount: event?.clickCount ?? 1,
        });
      },
      on: {
        keyDown: (event, { key, api }) => api.roving.handleKeyDown(key, event),
        focus: ({ key, api }) => api.roving.handleItemFocus(key),
      },
    }),
    icon: slot<ToolbarItemSlotProps, ToolbarItemPartState>({
      role: 'presentation',
      props: ITEM_PROPS_SCHEMA,
      present: (_s, { props }) => props.hasIcon === true && props.pending !== true,
      state: projectItemState,
    }),
    label: slot<ToolbarItemSlotProps, ToolbarItemPartState>({
      props: ITEM_PROPS_SCHEMA,
      present: (_s, { props }) => props.hasLabel === true,
      state: projectItemState,
    }),
    spinner: slot<ToolbarItemSlotProps, ToolbarItemPartState>({
      role: 'presentation',
      props: ITEM_PROPS_SCHEMA,
      present: (_s, { props }) => props.pending === true,
      state: projectItemState,
    }),
  }),
  agent: { actions: ['activate', 'setPressed', 'togglePressed', 'focus'] },
});

type ToolbarPrimitiveInstance = ReturnType<typeof toolbarPrimitive.create>;

/** Creates an external imperative controller for a `toolbar` instance. */
export function createToolbarController(): ToolbarController {
  return createController<ToolbarApi>();
}

/** Renders a `toolbar` component into a GPUI `NativeElement` using the active skin. */
export function renderToolbar(
  context: KitRenderContext | undefined,
  options: ToolbarRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(toolbarPrimitive, options, env, options.instance);
  const nonEmptyGroups = options.groups.filter((g) => g.items.length > 0);
  for (const group of nonEmptyGroups) {
    for (const item of group.items) {
      instance.part('item', toItemSlotProps(item));
    }
  }

  const s = instance.getState();
  const iconSize =
    (options.density ?? env.density) === 'compact'
      ? env.tokens.density.compact.glyph
      : env.tokens.density.regular.glyph;
  const container = s.orientation === 'vertical' ? 'column' : 'row';
  const shared = {
    instance,
    context,
    variant: s.orientation,
    density: options.density,
    size: options.size,
  };

  const rootChildren: Array<NativeElement | null> = [];
  for (let i = 0; i < nonEmptyGroups.length; i += 1) {
    const group = nonEmptyGroups[i];
    if (group === undefined) continue;
    if (i > 0) {
      rootChildren.push(
        renderPart({ ...shared, part: instance.part('separator', { id: `sep-${i}` }) }),
      );
    }
    const itemEls = group.items.map((item) => {
      const slotProps = toItemSlotProps(item);
      const iconNode = item.icon !== undefined ? svg(item.icon).size(iconSize) : item.iconText;
      return renderPart({
        ...shared,
        tone: item.tone,
        part: instance.part('item', slotProps),
        container: 'row',
        focused: item.focused,
        tooltip: item.tooltip,
        children: [
          renderPart({
            ...shared,
            tone: item.tone,
            part: instance.part('spinner', slotProps),
            pendingIndicator: true,
          }),
          renderPart({
            ...shared,
            tone: item.tone,
            part: instance.part('icon', slotProps),
            container: 'row',
            children: iconNode !== undefined ? [iconNode] : [],
          }),
          renderPart({
            ...shared,
            tone: item.tone,
            part: instance.part('label', slotProps),
            children: item.label !== undefined ? [item.label] : [],
          }),
        ],
      });
    });
    rootChildren.push(
      renderPart({
        ...shared,
        part: instance.part('group', { id: group.id, label: group.label }),
        container,
        children: itemEls,
      }),
    );
  }

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container,
    children: rootChildren,
  });
  return rootEl ?? div().id(options.id);
}

function syncToolbarFlags(options: ToolbarOptions) {
  return {
    orientation: options.orientation ?? ('horizontal' as const),
    loop: options.loop ?? true,
    disabled: options.disabled === true,
    ariaLabel: options.ariaLabel ?? 'Toolbar',
  };
}

function toItemSlotProps(item: ToolbarItemInput): ToolbarItemSlotProps {
  return {
    id: item.id,
    kind: item.kind ?? 'action',
    ariaLabel: item.ariaLabel,
    hasIcon: item.icon !== undefined || item.iconText !== undefined,
    hasLabel: item.label !== undefined && item.label.length > 0,
    pressed: item.pressed,
    disabled: item.disabled,
    focusableWhenDisabled: item.focusableWhenDisabled,
    pending: item.pending,
    onPress: item.onPress,
  };
}

function isRovingSkipped(s: ToolbarStoreState, props: ToolbarItemSlotProps): boolean {
  return (s.disabled || props.disabled === true) && props.focusableWhenDisabled !== true;
}

function isItemPressed(s: ToolbarStoreState, key: string, props: ToolbarItemSlotProps): boolean {
  if (props.kind !== 'toggle') return false;
  return props.pressed !== undefined ? props.pressed : s.pressedIds.includes(key);
}

function projectItemState(
  s: ToolbarStoreState,
  ctx: { readonly key: string; readonly props: ToolbarItemSlotProps },
): ToolbarItemPartState {
  const pressed = isItemPressed(s, ctx.key, ctx.props);
  return {
    kind: ctx.props.kind ?? 'action',
    selected: pressed,
    pressed,
    focused: s.focusedKey === ctx.key,
    disabled: s.disabled || ctx.props.disabled === true,
    focusableWhenDisabled: ctx.props.focusableWhenDisabled === true,
    pending: ctx.props.pending === true,
    iconOnly: ctx.props.hasLabel !== true,
  };
}
