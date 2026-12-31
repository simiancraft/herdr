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
import {
  type KitRenderContext,
  mountPrimitive,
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
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import { type ChangeDetails, type ControllerHandle, createController } from '../../store.ts';
import { createDisclosureRenderer } from '../disclosure-panel.ts';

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

const ACCORDION_SUB_PROPS_SCHEMA = {
  value: 'string',
  disabled: 'boolean',
  selected: 'boolean',
  pending: 'boolean',
  hasIdentity: 'boolean',
  hasCount: 'boolean',
  hasStatus: 'boolean',
  keepMounted: 'boolean',
} as const;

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
      state: (s) => ({ value: s.value, multiple: s.multiple, disabled: s.disabled }),
      attrs: (s) => ({
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.multiple ? { 'data-multiple': '' } : {}),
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
      state: projectAccordionItemState,
      attrs: (s, { key, props, api }) => {
        const open = s.value.includes(key);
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
      props: ACCORDION_SUB_PROPS_SCHEMA,
      state: projectAccordionItemState,
      attrs: (s) => ({ 'aria-level': String(s.headingLevel) }),
    }),
    trigger: slot<AccordionSubSlotProps, AccordionItemPartState>({
      role: 'button',
      focus: 'tab-stop',
      props: ACCORDION_SUB_PROPS_SCHEMA,
      keys: ['ArrowDown', 'ArrowUp', 'Home', 'End'],
      on: {
        keyDown: (event, { key, api }) => {
          api.roving.handleKeyDown(key, event);
        },
        focus: ({ key, api }) => {
          api.roving.handleItemFocus(key);
        },
      },
      state: projectAccordionItemState,
      attrs: (s, { id, key, props, api }) => {
        const open = s.value.includes(key);
        const disabled = api.isItemDisabled(key, props.disabled);
        const locked = api.isLockedOpen(key);
        const panelMounted = open || (props.keepMounted ?? s.keepMounted);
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
      props: ACCORDION_SUB_PROPS_SCHEMA,
      present: (s) => s.showIndicator,
      state: projectAccordionItemState,
    }),
    identity: slot<AccordionSubSlotProps, AccordionItemPartState>({
      role: 'presentation',
      props: ACCORDION_SUB_PROPS_SCHEMA,
      present: (_s, { props }) => props.hasIdentity === true,
      state: projectAccordionItemState,
    }),
    title: slot<AccordionSubSlotProps, AccordionItemPartState>({
      props: ACCORDION_SUB_PROPS_SCHEMA,
      state: projectAccordionItemState,
    }),
    count: slot<AccordionSubSlotProps, AccordionItemPartState>({
      props: ACCORDION_SUB_PROPS_SCHEMA,
      present: (_s, { props }) => props.hasCount === true,
      state: projectAccordionItemState,
    }),
    status: slot<AccordionSubSlotProps, AccordionItemPartState>({
      props: ACCORDION_SUB_PROPS_SCHEMA,
      present: (_s, { props }) => props.hasStatus === true,
      state: projectAccordionItemState,
    }),
    spinner: slot<AccordionSubSlotProps, AccordionItemPartState>({
      role: 'presentation',
      props: ACCORDION_SUB_PROPS_SCHEMA,
      present: (_s, { props }) => props.pending === true,
      state: projectAccordionItemState,
    }),
    panel: slot<AccordionSubSlotProps, AccordionItemPartState>({
      role: 'region',
      props: ACCORDION_SUB_PROPS_SCHEMA,
      present: (s, { key, props }) => s.value.includes(key) || (props.keepMounted ?? s.keepMounted),
      state: projectAccordionItemState,
      attrs: (s, { id, key }) => {
        const open = s.value.includes(key);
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

/** Creates an external imperative controller for an `accordion` instance. */
export function createAccordionController(): AccordionController {
  return createController<AccordionApi>();
}

/** Renders an `accordion` component into a GPUI `NativeElement` using the active skin. */
export function renderAccordion(
  context: KitRenderContext | undefined,
  options: AccordionRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(
    accordionPrimitive,
    {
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
    },
    env,
    options.instance,
  );

  for (const item of options.items) {
    instance.part('item', toItemSlotProps(item));
    instance.part('trigger', buildSubSlotProps(item));
  }

  const effectiveDensity = options.density ?? env.density;
  const identitySize =
    effectiveDensity === 'compact'
      ? env.tokens.density.compact.glyph
      : env.tokens.density.regular.glyph;
  const shared = {
    instance,
    context,
    variant: options.variant,
    density: options.density,
    size: options.size,
  };

  const renderPanel = createDisclosureRenderer(
    env.host === undefined ? options.instance : instance,
    env,
  );
  const reserveStatus = options.items.some((item) => item.statusMark !== undefined);
  const renderedItems = options.items.map((item) =>
    renderSingleAccordionItem(
      item,
      instance,
      shared,
      identitySize,
      env.tokens.space,
      reserveStatus,
      renderPanel,
    ),
  );

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'column',
    children: renderedItems,
  });

  return rootEl ?? div().id(options.id);
}

function renderSingleAccordionItem(
  item: AccordionItemInput,
  instance: AccordionPrimitiveInstance,
  shared: {
    readonly instance: AccordionPrimitiveInstance;
    readonly context: KitRenderContext | undefined;
    readonly variant: AccordionVariant | undefined;
    readonly density: KitDensity | undefined;
    readonly size: KitSize | undefined;
  },
  identitySize: number,
  space: ReturnType<typeof resolveRenderEnvironment>['tokens']['space'],
  reserveStatus: boolean,
  renderPanel: ReturnType<typeof createDisclosureRenderer>,
): NativeElement | null {
  const subProps = buildSubSlotProps(item);
  const indicatorPart = instance.part('indicator', subProps);
  const indicatorEl = renderPart({
    ...shared,
    part: indicatorPart,
    glyphOrientation: indicatorPart.state.open ? 'down' : 'right',
  });

  const identityNode =
    item.identityIcon !== undefined ? svg(item.identityIcon).size(identitySize) : item.identityText;
  const identityEl = renderPart({
    ...shared,
    part: instance.part('identity', subProps),
    container: 'row',
    children: identityNode !== undefined ? [identityNode] : [],
  });

  const titleContent = item.titleZone ?? item.title;
  const titleEl = renderPart({
    ...shared,
    part: instance.part('title', subProps),
    children: titleContent !== undefined ? [titleContent] : [],
  });

  const spinnerEl = renderPart({
    ...shared,
    part: instance.part('spinner', subProps),
    pendingIndicator: true,
  });
  const countEl = renderPart({
    ...shared,
    part: instance.part('count', subProps),
    container: 'row',
    children: item.count !== undefined ? [String(item.count)] : [],
  });
  const statusEl = renderPart({
    ...shared,
    part: instance.part('status', { ...subProps, hasStatus: reserveStatus }),
    container: 'row',
    tone: item.statusTone,
    children: item.statusMark !== undefined ? [item.statusMark] : [],
  });

  const leadChildren = [indicatorEl, identityEl, titleEl].filter(
    (child): child is NativeElement => child !== null,
  );
  const leadGroup = h_flex()
    .gap(space.s6)
    .items_center()
    .flex_1()
    .min_w(space.s0)
    .children(leadChildren);

  const trailChildren = [spinnerEl, countEl, statusEl].filter(
    (child): child is NativeElement => child !== null,
  );
  const trailGroup =
    trailChildren.length > 0
      ? h_flex().gap(space.s6).items_center().flex_none().children(trailChildren)
      : null;

  const triggerEl = renderPart({
    ...shared,
    part: instance.part('trigger', subProps),
    container: 'row',
    focused: item.focused,
    tooltip: item.tooltip,
    children: [leadGroup, trailGroup],
  });

  const headerEl = renderPart({
    ...shared,
    part: instance.part('header', subProps),
    container: 'column',
    children: [triggerEl],
  });

  const panel = instance.part('panel', subProps);
  // Interactive children leave the tab order as soon as the trigger closes.
  const bodyNode =
    item.contentZone ?? (item.content !== undefined ? div().child(item.content) : null);
  const panelEl = renderPanel({
    ...shared,
    part: panel,
    container: 'column',
    children: [item.contentZone && panel.attrs['data-state'] !== 'open' ? null : bodyNode],
  });

  return renderPart({
    ...shared,
    part: instance.part('item', toItemSlotProps(item)),
    container: 'column',
    children: [headerEl, panelEl],
  });
}

function toItemSlotProps(item: AccordionItemInput): AccordionItemSlotProps {
  return {
    value: item.value,
    disabled: item.disabled,
    selected: item.selected,
    pending: item.pending,
    onOpenChange: item.onOpenChange,
  };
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

function projectAccordionItemState(
  storeState: AccordionStoreState,
  ctx: {
    readonly key: string;
    readonly props: {
      readonly disabled?: boolean | undefined;
      readonly selected?: boolean | undefined;
      readonly pending?: boolean | undefined;
    };
    readonly api: AccordionApi;
  },
): AccordionItemPartState {
  return {
    open: storeState.value.includes(ctx.key),
    selected: ctx.props.selected === true,
    pending: ctx.props.pending === true,
    disabled: ctx.api.isItemDisabled(ctx.key, ctx.props.disabled),
    locked: ctx.api.isLockedOpen(ctx.key),
    focused: storeState.focusedKey === ctx.key,
  };
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
