/**
 * Headless `popover` primitive and GPUI adapter renderer.
 *
 * Opens a short anchored panel on demand while keeping its trigger visible.
 * Reuses `createPopup` (`behaviors/popup.ts`) with `restoreTriggerFocus` and
 * mounts the floating layer through `renderAnchoredPopup` (`adapter/popup-host.ts`).
 */

import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import { renderAnchoredPopup, restoreTriggerFocus } from '../../adapter/popup-host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createPopup,
  initialPopupState,
  type PopupAnchor,
  type PopupBehavior,
  type PopupBehaviorOptions,
  type PopupStateSlice,
  syncPopupState,
} from '../../behaviors/popup.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import { type ControllerHandle, createController } from '../../store.ts';

type PopoverZone =
  | NativeElement
  | string
  | readonly (NativeElement | string | null | undefined)[]
  | null
  | undefined;

interface PopoverApi
  extends Pick<
    PopupBehavior,
    'isOpen' | 'setOpen' | 'handleTriggerKeyDown' | 'handleSurfaceKeyDown' | 'handleOutsidePress'
  > {
  readonly getAnchor: () => PopupAnchor;
  readonly open: PopupBehavior['openPopup'];
  readonly close: PopupBehavior['closePopup'];
  readonly toggle: PopupBehavior['togglePopup'];
}

type PopoverController = ControllerHandle<PopoverApi>;

interface PopoverOptions extends PrimitiveBaseOptions, PopupBehaviorOptions {
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly triggerAriaLabel?: string | undefined;
  readonly closeAriaLabel?: string | undefined;
  readonly showClose?: boolean | undefined;
  readonly hasTitleZone?: boolean | undefined;
  readonly hasBody?: boolean | undefined;
  readonly hasFooter?: boolean | undefined;
  readonly hasCustomTrigger?: boolean | undefined;
  readonly onReturnFocus?: ((targetId: string) => void) | undefined;
  readonly controller?: PopoverController | undefined;
}

type PopoverStoreState = PopupStateSlice & ReturnType<typeof extractContentFlags>;
type PopoverPartState = Pick<
  PopoverStoreState,
  'open' | 'disabled' | 'anchor' | 'hasTitle' | 'hasDescription' | 'hasCustomTrigger'
>;
type PopoverSurfacePartState = Omit<PopoverPartState, 'disabled'>;

interface PopoverRenderOptions
  extends Omit<
    PopoverOptions,
    'id' | 'hasTitleZone' | 'hasBody' | 'hasFooter' | 'hasCustomTrigger'
  > {
  readonly id: string;
  readonly triggerLabel?: string | undefined;
  readonly triggerGlyph?: string | undefined;
  readonly triggerZone?: NativeElement | undefined;
  readonly titleZone?: NativeElement | undefined;
  readonly content?: string | undefined;
  readonly contentZone?: PopoverZone;
  readonly footerZone?: PopoverZone;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly density?: KitDensity | undefined;
  readonly instance?: ReturnType<typeof popoverPrimitive.create> | undefined;
}

export const popoverPrimitive = definePrimitive({
  name: 'popover',
  options: {
    open: 'boolean',
    defaultOpen: 'boolean',
    disabled: 'boolean',
    dismissOnEscape: 'boolean',
    dismissOnOutsidePress: 'boolean',
    anchor: 'string',
    onOpenChange: 'callback',
    title: 'string',
    description: 'string',
    ariaLabel: 'string',
    triggerAriaLabel: 'string',
    closeAriaLabel: 'string',
    showClose: 'boolean',
    hasTitleZone: 'boolean',
    hasBody: 'boolean',
    hasFooter: 'boolean',
    hasCustomTrigger: 'boolean',
    onReturnFocus: 'callback',
    controller: 'value',
  },
  state: (options: PopoverOptions): PopoverStoreState => ({
    ...initialPopupState(options, 'bottom_left'),
    returnFocusTarget: formatPartAddress(options.id ?? 'popover', 'trigger', ''),
    ...extractContentFlags(options),
  }),
  controlled: ['open'],
  sync: (options: PopoverOptions): Partial<PopoverStoreState> => ({
    ...syncPopupState(options, 'bottom_left'),
    ...extractContentFlags(options),
  }),
  api: (context): PopoverApi => {
    const popup = createPopup(context, {
      onReturnFocus: (targetId) => context.options().onReturnFocus?.(targetId),
    });
    return {
      isOpen: popup.isOpen,
      getAnchor: () => context.store.get().anchor,
      setOpen: popup.setOpen,
      open: popup.openPopup,
      close: popup.closePopup,
      toggle: popup.togglePopup,
      handleTriggerKeyDown: popup.handleTriggerKeyDown,
      handleSurfaceKeyDown: popup.handleSurfaceKeyDown,
      handleOutsidePress: popup.handleOutsidePress,
    };
  },
  slots: (slot) => {
    const own = slot<BaseSlotProps, PopoverPartState>;
    const surf = slot<BaseSlotProps, PopoverSurfacePartState>;
    return {
      root: own({
        state: projectPartState,
        attrs: (s) => ({
          'data-state': s.open ? 'open' : 'closed',
          'data-anchor': s.anchor,
          ...(s.disabled ? { 'data-disabled': '' } : {}),
        }),
      }),
      trigger: own({
        role: 'button',
        focus: 'tab-stop',
        keys: ['Escape'],
        state: projectPartState,
        attrs: (s, { id }) => ({
          id: `${id}-trigger`,
          'aria-haspopup': 'dialog',
          'aria-expanded': s.open ? 'true' : 'false',
          ...(s.open ? { 'aria-controls': `${id}-surface` } : {}),
          ...(s.triggerAriaLabel ? { 'aria-label': s.triggerAriaLabel } : {}),
          ...(s.disabled ? { 'data-disabled': '' } : {}),
          'data-state': s.open ? 'open' : 'closed',
          'data-anchor': s.anchor,
        }),
        press: ({ api, id }, event) => {
          const source = event?.source ?? 'pointer';
          api.toggle(
            source === 'keyboard' ? 'trigger-key' : 'trigger-press',
            source,
            formatPartAddress(id, 'trigger', ''),
          );
        },
        on: {
          keyDown: (event, { api, id }) => {
            api.handleTriggerKeyDown(event, formatPartAddress(id, 'trigger', ''));
          },
        },
      }),
      surface: surf({
        role: 'dialog',
        present: (s) => s.open,
        keys: ['Escape'],
        state: projectSurfaceState,
        attrs: (s, { id }) => ({
          id: `${id}-surface`,
          'aria-modal': 'false',
          ...(s.ariaLabel !== undefined
            ? { 'aria-label': s.ariaLabel }
            : s.hasTitle
              ? { 'aria-labelledby': `${id}-title` }
              : { 'aria-label': 'Popover' }),
          ...(s.hasDescription ? { 'aria-describedby': `${id}-description` } : {}),
          'data-state': 'open',
          'data-anchor': s.anchor,
        }),
        on: { keyDown: (event, { api }) => api.handleSurfaceKeyDown(event) },
      }),
      header: surf({
        present: (s) => s.open && s.hasHeader,
        state: projectSurfaceState,
        attrs: (s) => ({ 'data-anchor': s.anchor }),
      }),
      title: surf({
        role: 'heading',
        present: (s) => s.open && s.hasTitle,
        state: projectSurfaceState,
        attrs: (_s, { id }) => ({ id: `${id}-title`, 'aria-level': '3' }),
      }),
      description: surf({
        present: (s) => s.open && s.hasDescription,
        state: projectSurfaceState,
        attrs: (_s, { id }) => ({ id: `${id}-description` }),
      }),
      body: surf({ present: (s) => s.open && s.hasBody, state: projectSurfaceState }),
      footer: surf({ present: (s) => s.open && s.hasFooter, state: projectSurfaceState }),
      close: surf({
        role: 'button',
        focus: 'tab-stop',
        present: (s) => s.open && s.showClose,
        state: projectSurfaceState,
        attrs: (s, { id }) => ({ id: `${id}-close`, 'aria-label': s.closeAriaLabel }),
        press: ({ api }, event) => {
          api.close('close-press', event?.source ?? 'pointer');
        },
      }),
    };
  },
  agent: { actions: ['setOpen', 'open', 'close', 'toggle'] },
});

/** Creates an external imperative controller for a `popover` instance. */
export function createPopoverController(): PopoverController {
  return createController<PopoverApi>();
}

/** Renders a `popover` component into a GPUI `NativeElement` using the active skin. */
export function renderPopover(
  context: KitRenderContext | undefined,
  options: PopoverRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const bodyChildren = normalizeZone(options.contentZone);
  if (bodyChildren.length === 0 && options.content) {
    bodyChildren.push(div().whitespace_normal().child(options.content));
  }
  const footerChildren = normalizeZone(options.footerZone);

  const instance = mountPrimitive(
    popoverPrimitive,
    {
      ...options,
      hasTitleZone: options.titleZone !== undefined,
      hasBody: bodyChildren.length > 0,
      hasFooter: footerChildren.length > 0,
      hasCustomTrigger: options.triggerZone !== undefined,
      onReturnFocus: (targetAddress) => {
        restoreTriggerFocus(env.host, targetAddress);
        options.onReturnFocus?.(targetAddress);
      },
    },
    env,
    options.instance,
  );

  const s = instance.getState();
  const emit = (
    name: Parameters<typeof instance.part>[0],
    extra?: Omit<RenderPartOptions, 'instance' | 'part' | 'context'>,
  ) =>
    renderPart({
      instance,
      context,
      density: options.density,
      part: instance.part(name),
      ...extra,
    });

  const triggerEl = emit('trigger', {
    container: 'row',
    variant: s.hasCustomTrigger ? 'custom' : 'default',
    focused: options.focused,
    tooltip: options.tooltip,
    notifyOnActivation: true,
    children:
      options.triggerZone !== undefined
        ? [options.triggerZone]
        : [options.triggerGlyph, options.triggerLabel].filter((v): v is string => Boolean(v)),
  });

  const titleNode = options.titleZone ?? (s.title || null);
  const descriptionEl = emit('description', { children: s.hasDescription ? [s.description] : [] });
  descriptionEl?.whitespace_normal();
  const surfaceEl = emit('surface', {
    container: 'column',
    variant: s.anchor,
    notifyOnActivation: true,
    children: [
      emit('header', {
        container: 'row',
        styleOverride: !s.hasTitle ? { justifyContent: 'end' } : undefined,
        children: [
          emit('title', { children: titleNode !== null ? [titleNode] : [] }),
          emit('close', { container: 'row', notifyOnActivation: true, children: ['×'] }),
        ],
      }),
      descriptionEl,
      emit('body', { container: 'column', children: bodyChildren }),
      emit('footer', { container: 'row', children: footerChildren }),
    ],
  });

  const anchoredEl = renderAnchoredPopup({
    motion: { owner: instance, env },
    id: `${instance.id}-popup`,
    trigger: triggerEl ?? div().id(`${instance.id}-trigger-fallback`),
    open: s.open,
    surface: surfaceEl,
    anchor: s.anchor,
    dismissOnOutsidePress: s.dismissOnOutsidePress,
    onOutsidePress: () => instance.api.handleOutsidePress(),
  });
  return emit('root', { container: 'row', children: [anchoredEl] }) ?? div().id(options.id);
}

function extractContentFlags(options: PopoverOptions) {
  const title = options.title?.trim() ?? '';
  const description = options.description?.trim() ?? '';
  const showClose = options.showClose !== false;
  const hasTitle = title.length > 0 || options.hasTitleZone === true;
  return {
    title,
    description,
    ariaLabel: options.ariaLabel?.trim() || undefined,
    triggerAriaLabel: options.triggerAriaLabel?.trim() || undefined,
    closeAriaLabel: options.closeAriaLabel?.trim() || 'Close popover',
    showClose,
    hasTitle,
    hasDescription: description.length > 0,
    hasHeader: hasTitle || showClose,
    hasBody: options.hasBody === true,
    hasFooter: options.hasFooter === true,
    hasCustomTrigger: options.hasCustomTrigger === true,
  };
}

function projectPartState(s: PopoverStoreState): PopoverPartState {
  return {
    open: s.open,
    disabled: s.disabled,
    anchor: s.anchor,
    hasTitle: s.hasTitle,
    hasDescription: s.hasDescription,
    hasCustomTrigger: s.hasCustomTrigger,
  };
}

function projectSurfaceState(s: PopoverStoreState): PopoverSurfacePartState {
  const { disabled: _disabled, ...rest } = projectPartState(s);
  return rest;
}

function normalizeZone(zone: PopoverZone): Array<NativeElement | string> {
  if (zone === null || zone === undefined) return [];
  return Array.isArray(zone)
    ? zone.filter((item): item is NativeElement | string => item !== null && item !== undefined)
    : [zone as NativeElement | string];
}
