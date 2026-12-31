/**
 * Headless `drawer` primitive and GPUI adapter renderer.
 *
 * Reveals a docked edge panel (`right`, `left`, or `bottom`) while retaining
 * spatial context beside it in non-modal split mode, or behind a translucent
 * backdrop veil in modal mode. Reuses `createPopup` (`behaviors/popup.ts`) and
 * `restoreTriggerFocus` (`adapter/popup-host.ts`) for open/close state,
 * cancelable `onOpenChange` callbacks, Escape and backdrop dismissal, and focus
 * return to the invoking trigger.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import { enterOverlay } from '../../adapter/overlay-motion.ts';
import { restoreTriggerFocus } from '../../adapter/popup-host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  collectZoneModalIds,
  collectZoneTabStops,
  recordElementModalLayer,
  recordElementTabStops,
} from '../../adapter/tab-order.ts';
import {
  createPopup,
  initialPopupState,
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
import type { KitDensity, KitTone, SkinPartStyle } from '../../skins/contract.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import { type ControllerHandle, createController } from '../../store.ts';

export type DrawerSide = 'right' | 'left' | 'bottom';
type DrawerZone =
  | NativeElement
  | string
  | readonly (NativeElement | string | null | undefined)[]
  | null
  | undefined;

interface DrawerApi {
  readonly isOpen: PopupBehavior['isOpen'];
  readonly setOpen: PopupBehavior['setOpen'];
  readonly open: PopupBehavior['openPopup'];
  readonly close: PopupBehavior['closePopup'];
  readonly toggle: PopupBehavior['togglePopup'];
  readonly handleTriggerKeyDown: PopupBehavior['handleTriggerKeyDown'];
  readonly handleSurfaceKeyDown: PopupBehavior['handleSurfaceKeyDown'];
  readonly handleOutsidePress: PopupBehavior['handleOutsidePress'];
  readonly getSide: () => DrawerSide;
  readonly isModal: () => boolean;
}

type DrawerController = ControllerHandle<DrawerApi>;

interface DrawerOptions extends PrimitiveBaseOptions, Omit<PopupBehaviorOptions, 'anchor'> {
  readonly side?: DrawerSide | undefined;
  readonly modal?: boolean | undefined;
  readonly containFocus?: boolean | undefined;
  readonly size?: number | undefined;
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly closeLabel?: string | undefined;
  readonly showClose?: boolean | undefined;
  readonly hasTrigger?: boolean | undefined;
  readonly hasTitle?: boolean | undefined;
  readonly hasDescription?: boolean | undefined;
  readonly hasFooter?: boolean | undefined;
  readonly onReturnFocus?: ((targetId: string) => void) | undefined;
  readonly controller?: DrawerController | undefined;
}

interface DrawerStoreState extends PopupStateSlice {
  readonly side: DrawerSide;
  readonly modal: boolean;
  readonly containFocus: boolean;
  readonly size: number | undefined;
  readonly title: string;
  readonly description: string;
  readonly ariaLabel: string | undefined;
  readonly closeLabel: string;
  readonly showClose: boolean;
  readonly hasTrigger: boolean;
  readonly hasTitle: boolean;
  readonly hasDescription: boolean;
  readonly hasHeader: boolean;
  readonly hasFooter: boolean;
}

interface DrawerPartState {
  readonly open: boolean;
  readonly side: DrawerSide;
  readonly modal: boolean;
  readonly disabled: boolean;
}

interface DrawerRenderOptions
  extends Omit<DrawerOptions, 'id' | 'hasTrigger' | 'hasTitle' | 'hasDescription' | 'hasFooter'> {
  readonly id: string;
  readonly contextZone?: DrawerZone;
  readonly triggerLabel?: string | undefined;
  readonly triggerZone?: NativeElement | string | null | undefined;
  readonly titleZone?: NativeElement | string | null | undefined;
  readonly descriptionZone?: NativeElement | string | null | undefined;
  readonly bodyZone?: DrawerZone;
  readonly footerZone?: DrawerZone;
  readonly density?: KitDensity | undefined;
  readonly tone?: KitTone | undefined;
  readonly focused?: boolean | undefined;
  readonly triggerTooltip?: string | undefined;
  readonly instance?: ReturnType<typeof drawerPrimitive.create> | undefined;
}

export const drawerPrimitive = definePrimitive({
  name: 'drawer',
  options: {
    open: 'boolean',
    defaultOpen: 'boolean',
    disabled: 'boolean',
    dismissOnEscape: 'boolean',
    dismissOnOutsidePress: 'boolean',
    onOpenChange: 'callback',
    side: 'string',
    modal: 'boolean',
    containFocus: 'boolean',
    size: 'number',
    title: 'string',
    description: 'string',
    ariaLabel: 'string',
    closeLabel: 'string',
    showClose: 'boolean',
    hasTrigger: 'boolean',
    hasTitle: 'boolean',
    hasDescription: 'boolean',
    hasFooter: 'boolean',
    onReturnFocus: 'callback',
    controller: 'value',
  },
  state: buildInitialDrawerState,
  controlled: ['open'],
  sync: (o: DrawerOptions): Partial<DrawerStoreState> => ({
    ...syncPopupState(o),
    ...extractDrawerFlags(o),
  }),
  api: (ctx): DrawerApi => {
    const popup = createPopup(ctx, { onReturnFocus: (t) => ctx.options().onReturnFocus?.(t) });
    const invoker = (): string | undefined =>
      ctx.store.get().hasTrigger ? formatPartAddress(ctx.id, 'trigger', '') : undefined;
    return {
      isOpen: popup.isOpen,
      setOpen: (next, details, target) =>
        popup.setOpen(next, details, target ?? (next ? invoker() : undefined)),
      open: (reason, source, target) => popup.openPopup(reason, source, target ?? invoker()),
      close: popup.closePopup,
      toggle: (reason, source, target) => popup.togglePopup(reason, source, target ?? invoker()),
      handleTriggerKeyDown: (ev, target) => popup.handleTriggerKeyDown(ev, target ?? invoker()),
      handleSurfaceKeyDown: popup.handleSurfaceKeyDown,
      handleOutsidePress: popup.handleOutsidePress,
      getSide: () => ctx.store.get().side,
      isModal: () => ctx.store.get().modal,
    };
  },
  slots: (slot) => {
    const sideSlot = (present: (s: DrawerStoreState) => boolean) =>
      slot<BaseSlotProps, DrawerPartState>({
        present,
        state: projectDrawerPartState,
        attrs: (s) => ({ 'data-side': s.side }),
      });
    const layoutAttrs = (s: DrawerStoreState) => ({
      'data-state': s.open ? 'open' : 'closed',
      'data-side': s.side,
      'data-modal': s.modal ? 'true' : 'false',
    });
    return {
      root: slot<BaseSlotProps, DrawerPartState>({
        state: projectDrawerPartState,
        attrs: (s) => ({ ...layoutAttrs(s), ...(s.disabled ? { 'data-disabled': '' } : {}) }),
      }),
      context: slot<BaseSlotProps, DrawerPartState>({
        state: projectDrawerPartState,
        attrs: layoutAttrs,
      }),
      trigger: slot<BaseSlotProps, DrawerPartState>({
        role: 'button',
        focus: 'tab-stop',
        present: (s) => s.hasTrigger,
        state: projectDrawerPartState,
        keys: ['Escape'],
        press: ({ id, api }, ev) => {
          const src = ev?.source ?? 'pointer';
          api.toggle(
            src === 'keyboard' ? 'trigger-key' : 'trigger-press',
            src,
            formatPartAddress(id, 'trigger', ''),
          );
        },
        on: {
          keyDown: (ev, { id, api }) => {
            api.handleTriggerKeyDown(ev, formatPartAddress(id, 'trigger', ''));
          },
        },
        attrs: (s, { id }) => ({
          id: `${id}-trigger`,
          'aria-expanded': s.open ? 'true' : 'false',
          'aria-haspopup': 'dialog',
          ...(s.open ? { 'aria-controls': `${id}-panel` } : {}),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          'data-state': s.open ? 'open' : 'closed',
          'data-side': s.side,
        }),
      }),
      veil: slot<BaseSlotProps, DrawerPartState>({
        present: (s) => s.open && s.modal,
        state: projectDrawerPartState,
        press: ({ api }) => {
          api.handleOutsidePress();
        },
        attrs: (s, { id }) => ({
          id: `${id}-veil`,
          'aria-hidden': 'true',
          'data-state': 'open',
          'data-side': s.side,
          'data-dismissible': s.dismissOnOutsidePress ? 'true' : 'false',
        }),
      }),
      panel: slot<BaseSlotProps, DrawerPartState>({
        role: 'dialog',
        present: (s) => s.open,
        state: projectDrawerPartState,
        keys: ['Escape'],
        on: {
          keyDown: (ev, { api }) => {
            api.handleSurfaceKeyDown(ev);
          },
        },
        attrs: (s, { id }) => ({
          id: `${id}-panel`,
          'aria-modal': s.modal && s.containFocus ? 'true' : 'false',
          ...(s.ariaLabel !== undefined
            ? { 'aria-label': s.ariaLabel }
            : s.hasTitle
              ? { 'aria-labelledby': `${id}-title` }
              : { 'aria-label': 'Drawer' }),
          ...(s.hasDescription ? { 'aria-describedby': `${id}-description` } : {}),
          'data-state': 'open',
          'data-side': s.side,
          'data-modal': s.modal ? 'true' : 'false',
          'data-dismissible': s.dismissOnEscape ? 'true' : 'false',
        }),
      }),
      header: sideSlot((s) => s.open && s.hasHeader),
      title: slot<BaseSlotProps, DrawerPartState>({
        role: 'heading',
        present: (s) => s.open && s.hasTitle,
        state: projectDrawerPartState,
        attrs: (_s, { id }) => ({ id: `${id}-title`, 'aria-level': '2' }),
      }),
      description: slot<BaseSlotProps, DrawerPartState>({
        present: (s) => s.open && s.hasDescription,
        state: projectDrawerPartState,
        attrs: (_s, { id }) => ({ id: `${id}-description` }),
      }),
      body: sideSlot((s) => s.open),
      footer: sideSlot((s) => s.open && s.hasFooter),
      close: slot<BaseSlotProps, DrawerPartState>({
        role: 'button',
        focus: 'tab-stop',
        present: (s) => s.open && s.showClose,
        state: projectDrawerPartState,
        press: ({ api }, ev) => {
          api.close('close-press', ev?.source ?? 'pointer');
        },
        attrs: (s, { id }) => ({
          id: `${id}-close`,
          'aria-label': s.closeLabel,
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        }),
      }),
    };
  },
  agent: { actions: ['setOpen', 'open', 'close', 'toggle'] },
});

/** Creates an external imperative controller for a `drawer` instance. */
export function createDrawerController(): DrawerController {
  return createController<DrawerApi>();
}

/** Renders a `drawer` component into a GPUI `NativeElement` using the active skin. */
export function renderDrawer(
  context: KitRenderContext | undefined,
  options: DrawerRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    contextZone,
    triggerLabel,
    triggerZone,
    titleZone,
    descriptionZone,
    bodyZone,
    footerZone,
    density,
    tone,
    focused,
    triggerTooltip,
    instance: explicitInstance,
    onReturnFocus,
    ...primitiveOpts
  } = options;
  const contextChildren = normalizeZone(contextZone);
  const bodyChildren = normalizeZone(bodyZone);
  const footerChildren = normalizeZone(footerZone);

  const instance = mountPrimitive(
    drawerPrimitive,
    {
      ...primitiveOpts,
      hasTrigger: hasContent(triggerLabel, triggerZone),
      hasTitle: hasContent(options.title, titleZone),
      hasDescription: hasContent(options.description, descriptionZone),
      hasFooter: footerChildren.length > 0,
      onReturnFocus: (targetId) => {
        restoreTriggerFocus(env.host, targetId);
        onReturnFocus?.(targetId);
      },
    },
    env,
    explicitInstance,
  );

  const s = instance.getState();
  const base = { instance, context, density, tone };
  const variant = s.modal ? `${s.side}-modal` : s.side;
  const triggerNode = triggerZone ?? triggerLabel;
  const triggerEl = renderPart({
    ...base,
    part: instance.part('trigger'),
    container: 'row',
    focused,
    tooltip: triggerTooltip,
    notifyOnActivation: true,
    children: triggerNode !== undefined && triggerNode !== null ? [triggerNode] : [],
  });
  const contextEl = renderPart({
    ...base,
    part: instance.part('context'),
    container: 'column',
    children: [
      ...contextChildren,
      triggerEl !== null ? h_flex().flex_none().child(triggerEl) : null,
    ],
  });
  const headingParts = [
    renderPart({
      ...base,
      part: instance.part('title'),
      children: [titleZone ?? (s.title.length > 0 ? s.title : null)],
    }),
    renderPart({
      ...base,
      part: instance.part('description'),
      children: [descriptionZone ?? (s.description.length > 0 ? s.description : null)],
    }),
  ].filter((n): n is NativeElement => n !== null);
  const headingBlock =
    headingParts.length > 0
      ? v_flex().flex_1().min_w(env.tokens.space.s0).gap(env.tokens.space.s2).children(headingParts)
      : null;

  const panelSizeOverride: SkinPartStyle | undefined =
    s.size !== undefined
      ? s.side === 'bottom'
        ? { height: s.size }
        : { width: s.size }
      : undefined;
  const headerEl = renderPart({
    ...base,
    part: instance.part('header'),
    container: 'row',
    styleOverride: headingBlock === null ? { justifyContent: 'end' } : undefined,
    children: [
      headingBlock,
      renderPart({
        ...base,
        part: instance.part('close'),
        container: 'row',
        notifyOnActivation: true,
        children: ['×'],
      }),
    ],
  });
  const bodyEl = renderPart({
    ...base,
    part: instance.part('body'),
    container: 'column',
    children: bodyChildren,
  });
  const footerEl = renderPart({
    ...base,
    part: instance.part('footer'),
    container: 'row',
    children: footerChildren,
  });
  const innerStops =
    s.open && s.modal && s.containFocus ? collectZoneTabStops([headerEl, bodyEl, footerEl]) : [];
  const rawPanel = instance.part('panel');
  const panelPart =
    s.open && s.modal && s.containFocus && innerStops.length === 0
      ? { ...rawPanel, focusMode: 'tab-stop' as const }
      : rawPanel;
  const panelEl = renderPart({
    ...base,
    part: panelPart,
    variant,
    container: 'column',
    styleOverride: panelSizeOverride,
    notifyOnActivation: true,
    children: [headerEl, bodyEl, footerEl],
  });
  enterOverlay({ owner: instance, env }, instance.id, panelEl, s.side);
  const veilEl = renderPart({
    ...base,
    part: instance.part('veil'),
    variant: s.dismissOnOutsidePress ? 'dismissible' : 'non-dismissible',
    notifyOnActivation: true,
  });

  const dockedPanel =
    panelEl !== null && s.modal ? dockModalPanel(panelEl, s.side, env.tokens) : panelEl;
  const modalLayerId = `drawer:${instance.id}`;
  const nestedModalIds = s.open && panelEl !== null ? collectZoneModalIds(panelEl) : [];
  if (s.open && panelEl !== null) {
    env.host?.registerEscapeLayer({
      id: modalLayerId,
      blocksUnderlying: s.modal && s.containFocus,
      nestedIds: nestedModalIds,
      onEscape: () => s.dismissOnEscape && instance.api.close('escape-key', 'keyboard'),
    });
  } else {
    env.host?.releaseEscapeLayer(modalLayerId);
  }
  if (s.open && s.modal && s.containFocus && panelEl !== null) {
    if (veilEl !== null) {
      recordElementTabStops(veilEl, null);
    }
    if (dockedPanel !== null) {
      recordElementTabStops(dockedPanel, null);
      recordElementModalLayer(dockedPanel, modalLayerId);
    }
    env.host?.registerModalLayer({
      id: modalLayerId,
      addresses: collectZoneTabStops(panelEl),
      fallbackAddress: formatPartAddress(instance.id, 'panel', ''),
      nestedModalIds,
    });
  } else {
    env.host?.releaseModalLayer(modalLayerId, s.lastCloseReason !== 'outside-press');
  }
  const rootChildren = s.modal
    ? [contextEl, veilEl, dockedPanel]
    : s.side === 'left'
      ? [panelEl, contextEl]
      : [contextEl, panelEl];

  return (
    renderPart({
      ...base,
      part: instance.part('root'),
      variant,
      container: s.modal || s.side === 'bottom' ? 'column' : 'row',
      children: rootChildren,
    }) ?? div().id(options.id)
  );
}

function buildInitialDrawerState(options: DrawerOptions): DrawerStoreState {
  const popupSlice = initialPopupState(options);
  const flags = extractDrawerFlags(options);
  const returnFocusTarget =
    popupSlice.open && flags.hasTrigger && options.id !== undefined
      ? formatPartAddress(options.id, 'trigger', '')
      : null;
  return { ...popupSlice, returnFocusTarget, ...flags };
}

function extractDrawerFlags(o: DrawerOptions) {
  const title = o.title?.trim() ?? '';
  const description = o.description?.trim() ?? '';
  const hasTitle = title.length > 0 || o.hasTitle === true;
  const hasDescription = description.length > 0 || o.hasDescription === true;
  const showClose = o.showClose !== false;
  const size =
    typeof o.size === 'number' && Number.isFinite(o.size) && o.size > 0 ? o.size : undefined;
  return {
    side: o.side ?? ('right' as const),
    modal: o.modal === true,
    containFocus: o.containFocus !== false,
    size,
    title,
    description,
    ariaLabel: o.ariaLabel?.trim() || undefined,
    closeLabel: o.closeLabel?.trim() || 'Close drawer',
    showClose,
    hasTrigger: o.hasTrigger === true,
    hasTitle,
    hasDescription,
    hasHeader: hasTitle || hasDescription || showClose,
    hasFooter: o.hasFooter === true,
  };
}

function projectDrawerPartState(s: DrawerStoreState): DrawerPartState {
  return { open: s.open, side: s.side, modal: s.modal, disabled: s.disabled };
}

function dockModalPanel(panel: NativeElement, side: DrawerSide, tokens: KitTokens): NativeElement {
  const z = tokens.space.s0;
  const anchor = div().absolute();
  if (side === 'left') return anchor.top(z).bottom(z).left(z).child(panel);
  if (side === 'bottom') return anchor.left(z).right(z).bottom(z).child(panel);
  return anchor.top(z).bottom(z).right(z).child(panel);
}

function hasContent(
  text: string | undefined,
  zone: NativeElement | string | null | undefined,
): boolean {
  return (text !== undefined && text.trim().length > 0) || (zone !== undefined && zone !== null);
}

function normalizeZone(zone: DrawerZone): Array<NativeElement | string> {
  if (zone === null || zone === undefined) return [];
  return Array.isArray(zone)
    ? zone.filter((item): item is NativeElement | string => item !== null && item !== undefined)
    : [zone as NativeElement | string];
}
