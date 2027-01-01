/**
 * Headless `dialog` primitive and GPUI adapter renderer.
 *
 * Coordinates controlled and uncontrolled modal visibility, Escape and outside
 * veil dismissal guards, cancelable `onOpenChange` reasons, and trigger focus
 * restoration via `behaviors/popup.ts` and `adapter/popup-host.ts` while
 * delegating all visual styling to the active `KitSkin`.
 */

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
import type { KitSign } from '../../adapter/sign.ts';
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
  type PopupChangeReason,
  type PopupStateSlice,
  syncPopupState,
} from '../../behaviors/popup.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import { type ControllerHandle, createController } from '../../store.ts';

export type DialogRole = 'dialog' | 'alertdialog';
export type DialogChangeReason = PopupChangeReason;
export type DialogZone =
  | NativeElement
  | string
  | readonly (NativeElement | string | null | undefined)[]
  | null
  | undefined;

export interface DialogApi
  extends Pick<
    PopupBehavior,
    'isOpen' | 'setOpen' | 'handleTriggerKeyDown' | 'handleSurfaceKeyDown' | 'handleOutsidePress'
  > {
  readonly open: PopupBehavior['openPopup'];
  readonly close: PopupBehavior['closePopup'];
  readonly toggle: PopupBehavior['togglePopup'];
}

export type DialogController = ControllerHandle<DialogApi>;

export interface DialogOptions extends PrimitiveBaseOptions, PopupBehaviorOptions {
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly headingLevel?: number | undefined;
  readonly triggerLabel?: string | undefined;
  readonly closeLabel?: string | undefined;
  readonly showCloseButton?: boolean | undefined;
  readonly containFocus?: boolean | undefined;
  readonly hasTrigger?: boolean | undefined;
  readonly hasTitle?: boolean | undefined;
  readonly hasDescription?: boolean | undefined;
  readonly hasBody?: boolean | undefined;
  readonly hasFooter?: boolean | undefined;
  readonly returnFocusTarget?: string | undefined;
  readonly onReturnFocus?: ((targetId: string) => void) | undefined;
  readonly controller?: DialogController | undefined;
}

export interface DialogPartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly dismissOnEscape: boolean;
  readonly dismissOnOutsidePress: boolean;
  readonly showCloseButton: boolean;
}

type DialogStoreState = PopupStateSlice & ReturnType<typeof extractDialogFlags>;

export interface DialogRenderOptions
  extends Omit<
    DialogOptions,
    'id' | 'hasTrigger' | 'hasTitle' | 'hasDescription' | 'hasBody' | 'hasFooter'
  > {
  readonly id: string;
  readonly role?: DialogRole | undefined;
  readonly triggerZone?: NativeElement | null | undefined;
  readonly titleZone?: NativeElement | string | null | undefined;
  readonly descriptionZone?: NativeElement | string | null | undefined;
  readonly bodyZone?: DialogZone;
  readonly footerZone?: DialogZone;
  readonly size?: KitSize | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: ReturnType<typeof dialogPrimitive.create> | undefined;
}

export const dialogPrimitive = definePrimitive({
  name: 'dialog',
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
    headingLevel: 'number',
    triggerLabel: 'string',
    closeLabel: 'string',
    showCloseButton: 'boolean',
    containFocus: 'boolean',
    hasTrigger: 'boolean',
    hasTitle: 'boolean',
    hasDescription: 'boolean',
    hasBody: 'boolean',
    hasFooter: 'boolean',
    returnFocusTarget: 'string',
    onReturnFocus: 'callback',
    controller: 'value',
  },
  controlled: ['open'],
  state: (options: DialogOptions): DialogStoreState => {
    const popupSlice = initialPopupState(options);
    const flags = extractDialogFlags(options);
    const returnFocusTarget =
      options.returnFocusTarget ??
      (popupSlice.open && flags.hasTrigger && options.id !== undefined
        ? formatPartAddress(options.id, 'trigger', '')
        : null);
    return { ...popupSlice, returnFocusTarget, ...flags };
  },
  sync: (options: DialogOptions): Partial<DialogStoreState> => ({
    ...syncPopupState(options),
    ...(options.returnFocusTarget !== undefined
      ? { returnFocusTarget: options.returnFocusTarget }
      : {}),
    ...extractDialogFlags(options),
  }),
  api: (context): DialogApi => {
    const p = createPopup(context, {
      onReturnFocus: (targetId) => context.options().onReturnFocus?.(targetId),
    });
    return {
      isOpen: p.isOpen,
      setOpen: p.setOpen,
      open: p.openPopup,
      close: p.closePopup,
      toggle: p.togglePopup,
      handleTriggerKeyDown: p.handleTriggerKeyDown,
      handleSurfaceKeyDown: p.handleSurfaceKeyDown,
      handleOutsidePress: p.handleOutsidePress,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, DialogPartState>({
      state: projectState,
      attrs: (s) => ({
        'data-state': s.open ? 'open' : 'closed',
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
    }),
    trigger: slot<BaseSlotProps, DialogPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.hasTrigger,
      keys: ['Escape'],
      on: {
        keyDown: (ev, { id, api }) => {
          api.handleTriggerKeyDown(ev, formatPartAddress(id, 'trigger', ''));
        },
      },
      press: ({ id, api }, ev) => {
        const src = ev?.source ?? 'pointer';
        api.toggle(
          src === 'keyboard' ? 'trigger-key' : 'trigger-press',
          src,
          formatPartAddress(id, 'trigger', ''),
        );
      },
      state: projectState,
      attrs: (s, { id }) => ({
        id: `${id}-trigger`,
        'aria-haspopup': 'dialog',
        'aria-expanded': s.open ? 'true' : 'false',
        ...(s.open ? { 'aria-controls': `${id}-panel` } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        'data-state': s.open ? 'open' : 'closed',
      }),
    }),
    veil: slot<BaseSlotProps, DialogPartState>({
      present: (s) => s.open,
      state: projectState,
      attrs: (s, { id }) => ({
        id: `${id}-veil`,
        'data-state': 'open',
        'data-dismissible': s.dismissOnOutsidePress ? 'true' : 'false',
      }),
      press: ({ state, api }) => {
        if (state.dismissOnOutsidePress) api.handleOutsidePress();
      },
    }),
    panel: slot<BaseSlotProps, DialogPartState>({
      role: 'dialog',
      present: (s) => s.open,
      keys: ['Escape'],
      on: {
        keyDown: (ev, { api }) => {
          api.handleSurfaceKeyDown(ev);
        },
      },
      state: projectState,
      attrs: (s, { id }) => ({
        id: `${id}-panel`,
        'aria-modal': s.containFocus ? 'true' : 'false',
        ...(s.hasTitle
          ? { 'aria-labelledby': `${id}-title` }
          : s.ariaLabel !== undefined
            ? { 'aria-label': s.ariaLabel }
            : {}),
        ...(s.hasDescription ? { 'aria-describedby': `${id}-description` } : {}),
        'data-dismissible': s.dismissOnEscape ? 'true' : 'false',
        'data-state': 'open',
      }),
    }),
    header: slot<BaseSlotProps, DialogPartState>({
      present: (s) => s.open && (s.hasTitle || s.showCloseButton),
      state: projectState,
    }),
    title: slot<BaseSlotProps, DialogPartState>({
      role: 'heading',
      present: (s) => s.open && s.hasTitle,
      state: projectState,
      attrs: (s, { id }) => ({ id: `${id}-title`, 'aria-level': String(s.headingLevel) }),
    }),
    description: slot<BaseSlotProps, DialogPartState>({
      present: (s) => s.open && s.hasDescription,
      state: projectState,
      attrs: (_s, { id }) => ({ id: `${id}-description` }),
    }),
    body: slot<BaseSlotProps, DialogPartState>({
      present: (s) => s.open && s.hasBody,
      state: projectState,
    }),
    footer: slot<BaseSlotProps, DialogPartState>({
      present: (s) => s.open && s.hasFooter,
      state: projectState,
    }),
    close: slot<BaseSlotProps, DialogPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.open && s.showCloseButton,
      state: projectState,
      attrs: (s, { id }) => ({ id: `${id}-close`, 'aria-label': s.closeLabel }),
      press: ({ api }, ev) => {
        api.close('close-press', ev?.source ?? 'pointer');
      },
    }),
  }),
  agent: { actions: ['open', 'close', 'toggle'] },
});

/** Creates an external imperative controller for a `dialog` instance. */
export function createDialogController(): DialogController {
  return createController<DialogApi>();
}

/** Renders a `dialog` component into a GPUI `NativeElement` using the active skin. */
export function renderDialog(
  context: KitRenderContext | undefined,
  options: DialogRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const bodyChildren = normalizeZone(options.bodyZone);
  const footerChildren = normalizeZone(options.footerZone);
  const hasTrigger =
    options.triggerLabel !== undefined ||
    (options.triggerZone !== undefined && options.triggerZone !== null);

  const instance = mountPrimitive(
    dialogPrimitive,
    {
      ...options,
      hasTrigger,
      hasTitle:
        (options.titleZone !== undefined && options.titleZone !== null) ||
        (options.title?.trim().length ?? 0) > 0,
      hasDescription:
        (options.descriptionZone !== undefined && options.descriptionZone !== null) ||
        (options.description?.trim().length ?? 0) > 0,
      hasBody: bodyChildren.length > 0,
      hasFooter: footerChildren.length > 0,
      onReturnFocus: (targetId) => {
        restoreTriggerFocus(env.host, targetId);
        options.onReturnFocus?.(targetId);
      },
    },
    env,
    options.instance,
  );

  const s = instance.getState();
  const base = {
    instance,
    context,
    size: options.size,
    tone: options.tone,
    density: options.density,
  };
  const emit = (
    name: 'header' | 'title' | 'description' | 'body' | 'footer' | 'close',
    children: readonly (NativeElement | string | null | undefined)[],
    container?: 'div' | 'row' | 'column',
    extra?: { notifyOnActivation?: boolean; justifyEnd?: boolean; sign?: KitSign },
  ) =>
    renderPart({
      ...base,
      part: instance.part(name),
      container,
      notifyOnActivation: extra?.notifyOnActivation,
      sign: extra?.sign,
      styleOverride: extra?.justifyEnd ? { justifyContent: 'end' } : undefined,
      children,
    });

  const triggerNode = options.triggerZone ?? options.triggerLabel;
  const triggerEl = renderPart({
    ...base,
    part: instance.part('trigger'),
    container: 'row',
    focused: options.focused,
    tooltip: options.tooltip,
    notifyOnActivation: true,
    children: triggerNode !== undefined ? [triggerNode] : [],
  });

  const titleNode = options.titleZone ?? (s.title.length > 0 ? s.title : null);
  const descNode = options.descriptionZone ?? (s.description.length > 0 ? s.description : null);
  const descEl = emit('description', descNode !== null ? [descNode] : []);
  if (descEl !== null) descEl.whitespace_normal();

  const headerEl = emit(
    'header',
    [
      emit('title', titleNode !== null ? [titleNode] : []),
      emit('close', [], 'row', { notifyOnActivation: true, sign: 'close' }),
    ],
    'row',
    { justifyEnd: !s.hasTitle },
  );

  const rawPanel = instance.part('panel');
  const bodyEl = emit('body', bodyChildren, 'column');
  const footerEl = emit('footer', footerChildren, 'row');
  const innerStops =
    s.open && s.containFocus ? collectZoneTabStops([headerEl, descEl, bodyEl, footerEl]) : [];
  const basePanelPart =
    options.role === 'alertdialog' ? { ...rawPanel, role: 'alertdialog' as const } : rawPanel;
  const panelPart =
    s.open && s.containFocus && innerStops.length === 0
      ? { ...basePanelPart, focusMode: 'tab-stop' as const }
      : basePanelPart;
  const panelEl = renderPart({
    ...base,
    part: panelPart,
    container: 'column',
    notifyOnActivation: true,
    children: [headerEl, descEl, bodyEl, footerEl],
  });
  if (panelEl !== null) {
    panelEl.on_click((_ev, cx) => {
      cx.stop_propagation();
    });
  }

  enterOverlay({ owner: instance, env }, instance.id, panelEl, 'dialog');
  const veilEl = renderPart({
    ...base,
    part: instance.part('veil'),
    container: 'column',
    notifyOnActivation: s.dismissOnOutsidePress,
    children: [panelEl],
  });

  const modalLayerId = `dialog:${instance.id}`;
  const nestedModalIds = s.open && panelEl !== null ? collectZoneModalIds(panelEl) : [];
  if (s.open && panelEl !== null) {
    env.host?.registerEscapeLayer({
      id: modalLayerId,
      blocksUnderlying: s.containFocus,
      nestedIds: nestedModalIds,
      onEscape: () => s.dismissOnEscape && instance.api.close('escape-key', 'keyboard'),
    });
  } else {
    env.host?.releaseEscapeLayer(modalLayerId);
  }
  if (s.open && s.containFocus && panelEl !== null) {
    if (veilEl !== null) {
      recordElementTabStops(veilEl, null);
      recordElementModalLayer(veilEl, modalLayerId);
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

  return (
    renderPart({
      ...base,
      part: instance.part('root'),
      container: 'column',
      children: [triggerEl, veilEl],
    }) ?? div().id(options.id)
  );
}

function extractDialogFlags(options: DialogOptions) {
  const title = options.title?.trim() ?? '';
  const description = options.description?.trim() ?? '';
  const lvl = options.headingLevel;
  const headingLevel =
    typeof lvl === 'number' && Number.isFinite(lvl) ? Math.min(6, Math.max(1, Math.round(lvl))) : 2;
  return {
    title,
    description,
    ariaLabel: options.ariaLabel?.trim() || undefined,
    headingLevel,
    closeLabel: options.closeLabel?.trim() || 'Close dialog',
    showCloseButton: options.showCloseButton !== false,
    containFocus: options.containFocus !== false,
    hasTrigger: options.hasTrigger ?? options.triggerLabel !== undefined,
    hasTitle: options.hasTitle ?? title.length > 0,
    hasDescription: options.hasDescription ?? description.length > 0,
    hasBody: options.hasBody === true,
    hasFooter: options.hasFooter === true,
  };
}

function projectState(s: DialogStoreState): DialogPartState {
  return {
    open: s.open,
    disabled: s.disabled,
    dismissOnEscape: s.dismissOnEscape,
    dismissOnOutsidePress: s.dismissOnOutsidePress,
    showCloseButton: s.showCloseButton,
  };
}

function normalizeZone(zone: DialogZone): Array<NativeElement | string> {
  if (zone === null || zone === undefined) return [];
  return Array.isArray(zone)
    ? zone.filter((item): item is NativeElement | string => item !== null && item !== undefined)
    : [zone as NativeElement | string];
}
