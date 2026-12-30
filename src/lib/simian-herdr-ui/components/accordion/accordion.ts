/**
 * Headless `accordion` primitive and GPUI adapter renderer.
 *
 * Composes `createAccordionDisclosure` (`behaviors/disclosure.ts`) for single,
 * multiple, and non-collapsible panel state with `createRovingFocus`
 * (`behaviors/roving-focus.ts`) for ArrowUp, ArrowDown, Home, and End focus movement
 * across section header buttons.
 */

import { h_flex } from 'gpui-base';
import { div, type NativeElement, svg } from 'gpui-kit';
import { renderSkinGlyph, renderSkinPendingIndicator } from '../../adapter/apply-skin.ts';
import {
  type KitRenderContext,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type AccordionDisclosureBehavior,
  type AccordionDisclosureOptions,
  type AccordionDisclosureStateSlice,
  createAccordionDisclosure,
  type DisclosureChangeReason,
  initialAccordionDisclosureState,
  syncAccordionDisclosureState,
} from '../../behaviors/disclosure.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
  type PrimitiveInstance,
} from '../../define-primitive.ts';
import {
  type KitDensity,
  type KitSize,
  type KitTone,
  resolvePartStyle,
} from '../../skins/contract.ts';
import { NEUTRAL_SKIN } from '../../skins/neutral.ts';
import { type ChangeDetails, type ControllerHandle, createController } from '../../store.ts';

type AccordionVariant = 'default' | 'ghost' | 'separated';
type AccordionHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface AccordionItemSlotProps extends BaseSlotProps {
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly selected?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly onOpenChange?:
    | ((open: boolean, details: ChangeDetails<DisclosureChangeReason>) => void)
    | undefined;
}

export interface AccordionSubSlotProps extends BaseSlotProps {
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly selected?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly hasIdentity?: boolean | undefined;
  readonly hasCount?: boolean | undefined;
  readonly hasStatus?: boolean | undefined;
  readonly keepMounted?: boolean | undefined;
}

export interface AccordionRootState {
  readonly value: readonly string[];
  readonly multiple: boolean;
  readonly disabled: boolean;
}

export interface AccordionItemPartState {
  readonly open: boolean;
  readonly selected: boolean;
  readonly pending: boolean;
  readonly disabled: boolean;
  readonly locked: boolean;
  readonly focused: boolean;
}

interface AccordionStoreState extends AccordionDisclosureStateSlice {
  readonly keepMounted: boolean;
  readonly loop: boolean;
  readonly headingLevel: AccordionHeadingLevel;
  readonly showIndicator: boolean;
  readonly focusedKey: string | null;
}

export interface AccordionApi extends AccordionDisclosureBehavior {
  readonly roving: RovingFocusBehavior<AccordionStoreState, AccordionSubSlotProps>;
  readonly focus: (itemValue?: string) => string | null;
}

export type AccordionController = ControllerHandle<AccordionApi>;

export interface AccordionOptions extends PrimitiveBaseOptions, AccordionDisclosureOptions {
  readonly keepMounted?: boolean | undefined;
  readonly loop?: boolean | undefined;
  readonly headingLevel?: AccordionHeadingLevel | undefined;
  readonly showIndicator?: boolean | undefined;
  readonly controller?: AccordionController | undefined;
}

export interface AccordionItemInput {
  readonly value: string;
  readonly title?: string | undefined;
  readonly titleZone?: NativeElement | undefined;
  readonly identityIcon?: string | undefined;
  readonly identityText?: string | undefined;
  readonly count?: string | number | undefined;
  readonly statusMark?: string | undefined;
  readonly statusTone?: KitTone | undefined;
  readonly content?: string | undefined;
  readonly contentZone?: NativeElement | undefined;
  readonly selected?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly keepMounted?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly onOpenChange?:
    | ((open: boolean, details: ChangeDetails<DisclosureChangeReason>) => void)
    | undefined;
}

export interface AccordionRenderOptions {
  readonly id: string;
  readonly items: readonly AccordionItemInput[];
  readonly value?: readonly string[] | undefined;
  readonly defaultValue?: readonly string[] | undefined;
  readonly onValueChange?:
    | ((value: string[], details: ChangeDetails<DisclosureChangeReason>) => void)
    | undefined;
  readonly multiple?: boolean | undefined;
  readonly collapsible?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly keepMounted?: boolean | undefined;
  readonly loop?: boolean | undefined;
  readonly headingLevel?: AccordionHeadingLevel | undefined;
  readonly showIndicator?: boolean | undefined;
  readonly variant?: AccordionVariant | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly controller?: AccordionController | undefined;
  readonly instance?: AccordionPrimitiveInstance | undefined;
}

export const accordionPrimitive = definePrimitive({
  name: 'accordion',
  options: {
    value: 'list',
    defaultValue: 'list',
    onValueChange: 'callback',
    multiple: 'boolean',
    collapsible: 'boolean',
    disabled: 'boolean',
    keepMounted: 'boolean',
    loop: 'boolean',
    headingLevel: 'number',
    showIndicator: 'boolean',
    controller: 'value',
  },
  state: (options: AccordionOptions): AccordionStoreState => ({
    ...initialAccordionDisclosureState(options),
    keepMounted: options.keepMounted === true,
    loop: options.loop ?? true,
    headingLevel: options.headingLevel ?? 3,
    showIndicator: options.showIndicator ?? true,
    focusedKey: null,
  }),
  controlled: ['value'],
  sync: (options: AccordionOptions): Partial<AccordionStoreState> => ({
    ...syncAccordionDisclosureState(options),
    keepMounted: options.keepMounted === true,
    loop: options.loop ?? true,
    headingLevel: options.headingLevel ?? 3,
    showIndicator: options.showIndicator ?? true,
  }),
  api: (context): AccordionApi => {
    const disclosure = createAccordionDisclosure(context, 'item');
    const roving = createRovingFocus<AccordionOptions, AccordionStoreState, AccordionSubSlotProps>(
      context,
      {
        slot: 'trigger',
        stateKey: 'focusedKey',
        tabStopMode: 'all',
        orientation: () => 'vertical',
        loop: () => context.store.get().loop,
        disabled: ({ key, props }) => disclosure.isItemDisabled(key, props.disabled),
        preferred: ({ key }) => disclosure.isOpen(key),
      },
    );

    return {
      ...disclosure,
      roving,
      focus: (itemValue?: string) => roving.focus(itemValue),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, AccordionRootState>({
      state: (storeState) => ({
        value: storeState.value,
        multiple: storeState.multiple,
        disabled: storeState.disabled,
      }),
      attrs: (storeState) => ({
        ...(storeState.disabled ? { 'data-disabled': '' } : {}),
        ...(storeState.multiple ? { 'data-multiple': '' } : {}),
      }),
    }),
    item: slot<AccordionItemSlotProps, AccordionItemPartState>({
      props: {
        value: 'string',
        disabled: 'boolean',
        selected: 'boolean',
        pending: 'boolean',
        onOpenChange: 'callback',
      },
      state: (storeState, { key, props, api }) => buildItemPartState(storeState, key, api, props),
      attrs: (storeState, { key, props, api }) => {
        const open = storeState.value.includes(key);
        const disabled = api.isItemDisabled(key, props.disabled);
        return {
          'data-state': open ? 'open' : 'closed',
          ...(props.selected === true ? { 'data-selected': '' } : {}),
          ...(props.pending === true ? { 'data-pending': '' } : {}),
          ...(disabled ? { 'data-disabled': '' } : {}),
        };
      },
    }),
    header: slot<AccordionSubSlotProps, AccordionItemPartState>({
      role: 'heading',
      props: {
        value: 'string',
        disabled: 'boolean',
        selected: 'boolean',
        pending: 'boolean',
        hasIdentity: 'boolean',
        hasCount: 'boolean',
        hasStatus: 'boolean',
        keepMounted: 'boolean',
      },
      state: (storeState, { key, props, api }) => buildItemPartState(storeState, key, api, props),
      attrs: (storeState) => ({
        'aria-level': String(storeState.headingLevel),
      }),
    }),
    trigger: slot<AccordionSubSlotProps, AccordionItemPartState>({
      role: 'button',
      focus: 'tab-stop',
      props: {
        value: 'string',
        disabled: 'boolean',
        selected: 'boolean',
        pending: 'boolean',
        hasIdentity: 'boolean',
        hasCount: 'boolean',
        hasStatus: 'boolean',
        keepMounted: 'boolean',
      },
      keys: ['ArrowDown', 'ArrowUp', 'Home', 'End'],
      on: {
        keyDown: (event, { key, api }) => {
          api.roving.handleKeyDown(key, event);
        },
        focus: ({ key, api }) => {
          api.roving.handleItemFocus(key);
        },
      },
      state: (storeState, { key, props, api }) => buildItemPartState(storeState, key, api, props),
      attrs: (storeState, { id, key, props, api }) => {
        const open = storeState.value.includes(key);
        const disabled = api.isItemDisabled(key, props.disabled);
        const locked = api.isLockedOpen(key);
        const panelMounted = open || (props.keepMounted ?? storeState.keepMounted);
        return {
          id: `${id}-trigger-${sanitizeKey(key)}`,
          'aria-expanded': open ? 'true' : 'false',
          ...(panelMounted ? { 'aria-controls': `${id}-panel-${sanitizeKey(key)}` } : {}),
          ...(disabled || locked ? { 'aria-disabled': 'true' } : {}),
          ...(props.pending === true ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
          ...(props.selected === true ? { 'data-selected': '' } : {}),
          'data-state': open ? 'open' : 'closed',
          ...(disabled ? { 'data-disabled': '' } : {}),
        };
      },
      press: ({ key, props, api }, event) => {
        if (api.isItemDisabled(key, props.disabled)) return;
        api.toggle(key, { reason: 'trigger-press', source: event?.source });
      },
    }),
    indicator: slot<AccordionSubSlotProps, AccordionItemPartState>({
      role: 'presentation',
      props: {
        value: 'string',
        disabled: 'boolean',
        selected: 'boolean',
        pending: 'boolean',
        hasIdentity: 'boolean',
        hasCount: 'boolean',
        hasStatus: 'boolean',
        keepMounted: 'boolean',
      },
      present: (storeState) => storeState.showIndicator,
      state: (storeState, { key, props, api }) => buildItemPartState(storeState, key, api, props),
    }),
    identity: slot<AccordionSubSlotProps, AccordionItemPartState>({
      role: 'presentation',
      props: {
        value: 'string',
        disabled: 'boolean',
        selected: 'boolean',
        pending: 'boolean',
        hasIdentity: 'boolean',
        hasCount: 'boolean',
        hasStatus: 'boolean',
        keepMounted: 'boolean',
      },
      present: (_storeState, { props }) => props.hasIdentity === true,
      state: (storeState, { key, props, api }) => buildItemPartState(storeState, key, api, props),
    }),
    title: slot<AccordionSubSlotProps, AccordionItemPartState>({
      props: {
        value: 'string',
        disabled: 'boolean',
        selected: 'boolean',
        pending: 'boolean',
        hasIdentity: 'boolean',
        hasCount: 'boolean',
        hasStatus: 'boolean',
        keepMounted: 'boolean',
      },
      state: (storeState, { key, props, api }) => buildItemPartState(storeState, key, api, props),
    }),
    count: slot<AccordionSubSlotProps, AccordionItemPartState>({
      props: {
        value: 'string',
        disabled: 'boolean',
        selected: 'boolean',
        pending: 'boolean',
        hasIdentity: 'boolean',
        hasCount: 'boolean',
        hasStatus: 'boolean',
        keepMounted: 'boolean',
      },
      present: (_storeState, { props }) => props.hasCount === true,
      state: (storeState, { key, props, api }) => buildItemPartState(storeState, key, api, props),
    }),
    status: slot<AccordionSubSlotProps, AccordionItemPartState>({
      props: {
        value: 'string',
        disabled: 'boolean',
        selected: 'boolean',
        pending: 'boolean',
        hasIdentity: 'boolean',
        hasCount: 'boolean',
        hasStatus: 'boolean',
        keepMounted: 'boolean',
      },
      present: (_storeState, { props }) => props.hasStatus === true,
      state: (storeState, { key, props, api }) => buildItemPartState(storeState, key, api, props),
    }),
    spinner: slot<AccordionSubSlotProps, AccordionItemPartState>({
      role: 'presentation',
      props: {
        value: 'string',
        disabled: 'boolean',
        selected: 'boolean',
        pending: 'boolean',
        hasIdentity: 'boolean',
        hasCount: 'boolean',
        hasStatus: 'boolean',
        keepMounted: 'boolean',
      },
      present: (_storeState, { props }) => props.pending === true,
      state: (storeState, { key, props, api }) => buildItemPartState(storeState, key, api, props),
    }),
    panel: slot<AccordionSubSlotProps, AccordionItemPartState>({
      role: 'region',
      props: {
        value: 'string',
        disabled: 'boolean',
        selected: 'boolean',
        pending: 'boolean',
        hasIdentity: 'boolean',
        hasCount: 'boolean',
        hasStatus: 'boolean',
        keepMounted: 'boolean',
      },
      present: (storeState, { key, props }) =>
        storeState.value.includes(key) || (props.keepMounted ?? storeState.keepMounted),
      state: (storeState, { key, props, api }) => buildItemPartState(storeState, key, api, props),
      attrs: (storeState, { id, key }) => {
        const open = storeState.value.includes(key);
        return {
          id: `${id}-panel-${sanitizeKey(key)}`,
          'aria-labelledby': `${id}-trigger-${sanitizeKey(key)}`,
          ...(!open ? { 'aria-hidden': 'true' } : {}),
          'data-state': open ? 'open' : 'closed',
        };
      },
    }),
  }),
  agent: {
    actions: ['setValue', 'open', 'close', 'toggle', 'openAll', 'closeAll'],
  },
});

type AccordionPrimitiveInstance = ReturnType<typeof accordionPrimitive.create>;

/**
 * Creates an external imperative controller for an `accordion` instance.
 */
export function createAccordionController(): AccordionController {
  return createController<AccordionApi>();
}

/**
 * Renders an `accordion` component into a GPUI `NativeElement` using the active skin.
 */
export function renderAccordion(
  context: KitRenderContext | undefined,
  options: AccordionRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const primitiveOpts: AccordionOptions = {
    id: options.id,
    ...(options.value !== undefined ? { value: options.value } : {}),
    ...(options.defaultValue !== undefined ? { defaultValue: options.defaultValue } : {}),
    onValueChange: options.onValueChange,
    multiple: options.multiple,
    collapsible: options.collapsible,
    disabled: options.disabled,
    keepMounted: options.keepMounted,
    loop: options.loop,
    headingLevel: options.headingLevel,
    showIndicator: options.showIndicator,
    controller: options.controller,
  };

  const instance: AccordionPrimitiveInstance =
    options.instance ??
    (env.host !== undefined
      ? env.host.use(accordionPrimitive, primitiveOpts)
      : accordionPrimitive.create(primitiveOpts));

  if (options.instance !== undefined) {
    instance.setOptions(primitiveOpts);
  }
  instance.beginRenderPass();

  // Pre-register items and triggers in document order so roving focus and openAll
  // see the complete collection during the current render pass.
  for (const item of options.items) {
    instance.part('item', {
      value: item.value,
      disabled: item.disabled,
      selected: item.selected,
      pending: item.pending,
      onOpenChange: item.onOpenChange,
    });
    instance.part('trigger', buildSubSlotProps(item));
  }

  const genericInstance = instance as unknown as PrimitiveInstance;
  const effectiveDensity = options.density ?? env.density;
  const identitySize =
    effectiveDensity === 'compact'
      ? env.tokens.density.compact.glyph
      : env.tokens.density.regular.glyph;
  const renderedItems: (NativeElement | null)[] = [];

  for (const item of options.items) {
    const subProps = buildSubSlotProps(item);

    const indicatorPart = instance.part('indicator', subProps);
    const indicatorStyle = resolvePartStyle(
      env.skin,
      env.tokens,
      {
        component: 'accordion',
        part: 'indicator',
        variant: options.variant,
        density: effectiveDensity,
        size: options.size,
        states: [
          indicatorPart.state.open ? 'open' : 'closed',
          ...(indicatorPart.state.disabled ? (['disabled'] as const) : []),
        ],
      },
      NEUTRAL_SKIN,
    );
    const indicatorGlyph = renderSkinGlyph(
      indicatorStyle,
      indicatorPart.state.open ? 'down' : 'right',
    );
    const indicatorEl = renderPart({
      instance: genericInstance,
      part: indicatorPart,
      context,
      variant: options.variant,
      density: options.density,
      size: options.size,
      children: [indicatorGlyph],
    });

    const identityNode =
      item.identityIcon !== undefined
        ? svg(item.identityIcon).size(identitySize)
        : item.identityText;
    const identityEl = renderPart({
      instance: genericInstance,
      part: instance.part('identity', subProps),
      context,
      container: 'row',
      variant: options.variant,
      density: options.density,
      size: options.size,
      children: identityNode !== undefined ? [identityNode] : [],
    });

    const titleContent = item.titleZone ?? item.title;
    const titleEl = renderPart({
      instance: genericInstance,
      part: instance.part('title', subProps),
      context,
      variant: options.variant,
      density: options.density,
      size: options.size,
      children: titleContent !== undefined ? [titleContent] : [],
    });

    const spinnerStyle = resolvePartStyle(
      env.skin,
      env.tokens,
      {
        component: 'accordion',
        part: 'spinner',
        variant: options.variant,
        density: effectiveDensity,
        size: options.size,
        states: item.pending === true ? ['busy'] : [],
      },
      NEUTRAL_SKIN,
    );
    const spinnerEl = renderPart({
      instance: genericInstance,
      part: instance.part('spinner', subProps),
      context,
      variant: options.variant,
      density: options.density,
      size: options.size,
      children: [renderSkinPendingIndicator(spinnerStyle, env.tokens, env.reducedMotion)],
    });

    const countEl = renderPart({
      instance: genericInstance,
      part: instance.part('count', subProps),
      context,
      variant: options.variant,
      density: options.density,
      size: options.size,
      children: item.count !== undefined ? [String(item.count)] : [],
    });

    const statusEl = renderPart({
      instance: genericInstance,
      part: instance.part('status', subProps),
      context,
      variant: options.variant,
      tone: item.statusTone,
      density: options.density,
      size: options.size,
      children: item.statusMark !== undefined ? [item.statusMark] : [],
    });

    const leadChildren = [indicatorEl, identityEl, titleEl].filter(
      (child): child is NativeElement => child !== null,
    );
    const leadGroup = h_flex()
      .gap(env.tokens.space.s6)
      .items_center()
      .flex_1()
      .min_w(env.tokens.space.s0)
      .children(leadChildren);

    const trailChildren = [spinnerEl, countEl, statusEl].filter(
      (child): child is NativeElement => child !== null,
    );
    const trailGroup =
      trailChildren.length > 0
        ? h_flex().gap(env.tokens.space.s6).items_center().flex_none().children(trailChildren)
        : null;

    const triggerPart = instance.part('trigger', subProps);
    const triggerEl = renderPart({
      instance: genericInstance,
      part: triggerPart,
      context,
      container: 'row',
      variant: options.variant,
      density: options.density,
      size: options.size,
      focused: item.focused,
      tooltip: item.tooltip,
      children: [leadGroup, trailGroup],
    });

    const headerEl = renderPart({
      instance: genericInstance,
      part: instance.part('header', subProps),
      context,
      container: 'column',
      variant: options.variant,
      density: options.density,
      size: options.size,
      children: [triggerEl],
    });

    const bodyNode =
      item.contentZone ?? (item.content !== undefined ? div().child(item.content) : null);

    const panelEl = renderPart({
      instance: genericInstance,
      part: instance.part('panel', subProps),
      context,
      container: 'column',
      variant: options.variant,
      density: options.density,
      size: options.size,
      children: [bodyNode],
    });

    const itemEl = renderPart({
      instance: genericInstance,
      part: instance.part('item', {
        value: item.value,
        disabled: item.disabled,
        selected: item.selected,
        pending: item.pending,
        onOpenChange: item.onOpenChange,
      }),
      context,
      container: 'column',
      variant: options.variant,
      density: options.density,
      size: options.size,
      children: [headerEl, panelEl],
    });

    renderedItems.push(itemEl);
  }

  const rootEl = renderPart({
    instance: genericInstance,
    part: instance.part('root'),
    context,
    container: 'column',
    variant: options.variant,
    density: options.density,
    size: options.size,
    children: renderedItems,
  });

  return rootEl ?? div().id(options.id);
}

function buildSubSlotProps(item: AccordionItemInput): AccordionSubSlotProps {
  return {
    value: item.value,
    disabled: item.disabled,
    selected: item.selected,
    pending: item.pending,
    hasIdentity: item.identityIcon !== undefined || item.identityText !== undefined,
    hasCount: item.count !== undefined,
    hasStatus: item.statusMark !== undefined,
    keepMounted: item.keepMounted,
  };
}

function buildItemPartState(
  storeState: AccordionStoreState,
  key: string,
  api: AccordionApi,
  props: {
    readonly disabled?: boolean | undefined;
    readonly selected?: boolean | undefined;
    readonly pending?: boolean | undefined;
  },
): AccordionItemPartState {
  return {
    open: storeState.value.includes(key),
    selected: props.selected === true,
    pending: props.pending === true,
    disabled: api.isItemDisabled(key, props.disabled),
    locked: api.isLockedOpen(key),
    focused: storeState.focusedKey === key,
  };
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
