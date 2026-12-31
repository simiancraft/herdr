/**
 * Headless `collapsible` primitive and GPUI adapter renderer.
 *
 * Reuses `createDisclosure` (`behaviors/disclosure.ts`) for controlled and
 * uncontrolled single-panel state, cancelable `onOpenChange` callbacks, and
 * disabled guards while delegating visual styling to the active `KitSkin`.
 */

import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createDisclosure,
  initialDisclosureState,
  type SingleDisclosureBehavior,
  type SingleDisclosureOptions,
  type SingleDisclosureStateSlice,
  syncDisclosureState,
} from '../../behaviors/disclosure.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import { type ControllerHandle, createController } from '../../store.ts';
import { createDisclosureRenderer } from '../disclosure-panel.ts';

export type CollapsibleApi = Omit<SingleDisclosureBehavior, 'handleKeyDown'>;
export type CollapsibleController = ControllerHandle<CollapsibleApi>;

interface CollapsibleOptions extends PrimitiveBaseOptions, SingleDisclosureOptions {
  readonly keepMounted?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly hasCount?: boolean | undefined;
  readonly controller?: CollapsibleController | undefined;
}

interface CollapsiblePartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
}

interface CollapsibleStoreState extends SingleDisclosureStateSlice {
  readonly keepMounted: boolean;
  readonly pending: boolean;
  readonly hasCount: boolean;
}

export interface CollapsibleRenderOptions extends SingleDisclosureOptions {
  readonly id: string;
  readonly title?: string | undefined;
  readonly titleZone?: NativeElement | undefined;
  readonly count?: string | number | undefined;
  readonly content?: string | undefined;
  readonly contentZone?: NativeElement | undefined;
  readonly keepMounted?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly density?: KitDensity | undefined;
  readonly controller?: CollapsibleController | undefined;
  readonly instance?: CollapsiblePrimitiveInstance | undefined;
}

export const collapsiblePrimitive = definePrimitive({
  name: 'collapsible',
  options: {
    open: 'boolean',
    defaultOpen: 'boolean',
    onOpenChange: 'callback',
    disabled: 'boolean',
    keepMounted: 'boolean',
    pending: 'boolean',
    hasCount: 'boolean',
    controller: 'value',
  },
  state: (options: CollapsibleOptions): CollapsibleStoreState => ({
    ...initialDisclosureState(options),
    ...extractCollapsibleFlags(options),
  }),
  controlled: ['open'],
  sync: (options: CollapsibleOptions): Partial<CollapsibleStoreState> => ({
    ...syncDisclosureState(options),
    ...extractCollapsibleFlags(options),
  }),
  api: (context): CollapsibleApi => {
    const { isOpen, setOpen, open, close, toggle } = createDisclosure(context);
    return { isOpen, setOpen, open, close, toggle };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, CollapsiblePartState>({
      state: projectCollapsiblePartState,
      attrs: (s) => ({
        'data-state': s.open ? 'open' : 'closed',
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.pending ? { 'data-pending': '' } : {}),
      }),
    }),
    trigger: slot<BaseSlotProps, CollapsiblePartState>({
      role: 'button',
      focus: 'tab-stop',
      state: projectCollapsiblePartState,
      attrs: (s, { id }) => ({
        id: `${id}-trigger`,
        'aria-expanded': s.open ? 'true' : 'false',
        ...(s.open || s.keepMounted ? { 'aria-controls': `${id}-panel` } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        'data-state': s.open ? 'open' : 'closed',
      }),
      press: ({ api }, event) => {
        api.toggle({ reason: 'trigger-press', source: event?.source });
      },
    }),
    title: slot<BaseSlotProps, CollapsiblePartState>({ state: projectCollapsiblePartState }),
    count: slot<BaseSlotProps, CollapsiblePartState>({
      present: (s) => s.hasCount,
      state: projectCollapsiblePartState,
    }),
    spinner: slot<BaseSlotProps, CollapsiblePartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectCollapsiblePartState,
    }),
    chevron: slot<BaseSlotProps, CollapsiblePartState>({
      role: 'presentation',
      state: projectCollapsiblePartState,
      attrs: (s) => ({ 'data-state': s.open ? 'open' : 'closed' }),
    }),
    body: slot<BaseSlotProps, CollapsiblePartState>({
      role: 'region',
      present: (s) => s.open || s.keepMounted,
      state: projectCollapsiblePartState,
      attrs: (s, { id }) => ({
        id: `${id}-panel`,
        'aria-labelledby': `${id}-trigger`,
        ...(!s.open ? { 'aria-hidden': 'true' } : {}),
        'data-state': s.open ? 'open' : 'closed',
      }),
    }),
  }),
  agent: { actions: ['setOpen', 'open', 'close', 'toggle'] },
});

type CollapsiblePrimitiveInstance = ReturnType<typeof collapsiblePrimitive.create>;

/** Creates an external imperative controller for a `collapsible` instance. */
export function createCollapsibleController(): CollapsibleController {
  return createController<CollapsibleApi>();
}

/** Renders a `collapsible` component into a GPUI `NativeElement` using the active skin. */
export function renderCollapsible(
  context: KitRenderContext | undefined,
  options: CollapsibleRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(
    collapsiblePrimitive,
    {
      id: options.id,
      ...(options.open !== undefined ? { open: options.open } : {}),
      ...(options.defaultOpen !== undefined ? { defaultOpen: options.defaultOpen } : {}),
      onOpenChange: options.onOpenChange,
      disabled: options.disabled,
      keepMounted: options.keepMounted,
      pending: options.pending,
      hasCount: options.count !== undefined,
      controller: options.controller,
    },
    env,
    options.instance,
  );

  const shared = { instance, context, density: options.density };
  const titleNode = options.titleZone ?? options.title;
  const titleEl = renderPart({
    ...shared,
    part: instance.part('title'),
    children: titleNode !== undefined ? [titleNode] : [],
  });
  const chevronPart = instance.part('chevron');
  const trail = [
    renderPart({ ...shared, part: instance.part('spinner'), pendingIndicator: true }),
    renderPart({
      ...shared,
      part: instance.part('count'),
      children: options.count !== undefined ? [String(options.count)] : [],
    }),
    renderPart({
      ...shared,
      part: chevronPart,
      glyphOrientation: chevronPart.state.open ? 'down' : 'right',
    }),
  ].filter((child): child is NativeElement => child !== null);

  const triggerEl = renderPart({
    ...shared,
    part: instance.part('trigger'),
    container: 'row',
    focused: options.focused,
    tooltip: options.tooltip,
    children: [
      titleEl,
      h_flex().gap(env.tokens.space.s6).items_center().flex_none().children(trail),
    ],
  });
  const panel = instance.part('body');
  // Interactive children leave the tab order as soon as the trigger closes.
  const bodyNode =
    options.contentZone ?? (options.content !== undefined ? div().child(options.content) : null);
  const renderPanel = createDisclosureRenderer(
    env.host === undefined ? options.instance : instance,
    env,
  );
  const bodyEl = renderPanel({
    ...shared,
    part: panel,
    container: 'column',
    children: [options.contentZone && panel.attrs['data-state'] !== 'open' ? null : bodyNode],
  });
  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'column',
    children: [triggerEl, bodyEl],
  });

  return rootEl ?? div().id(options.id);
}

function extractCollapsibleFlags(options: CollapsibleOptions) {
  return {
    keepMounted: options.keepMounted === true,
    pending: options.pending === true,
    hasCount: options.hasCount === true,
  };
}

function projectCollapsiblePartState(s: CollapsibleStoreState): CollapsiblePartState {
  return { open: s.open, disabled: s.disabled, pending: s.pending };
}
