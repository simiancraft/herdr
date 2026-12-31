/**
 * Headless `alert-dialog` primitive and GPUI adapter renderer.
 *
 * Requires an explicit decision before returning to the underlying task and
 * clearly distinguishes safe cancellation from the consequential action.
 * Composes `renderDialog` (`role: 'alertdialog'`) and paired `renderButton`
 * actions while defaulting `dismissOnOutsidePress` and `showCloseButton` to
 * `false` so outside veil clicks never silently dismiss the decision.
 */

import { h_flex } from 'gpui-base';
import { div, type NativeElement, svg } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import { restoreTriggerFocus } from '../../adapter/popup-host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  renderSlotPendingMark,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createPopup,
  initialPopupState,
  type PopupStateSlice,
  syncPopupState,
} from '../../behaviors/popup.ts';
import { type BaseSlotProps, definePrimitive } from '../../define-primitive.ts';
import type { KitTone } from '../../skins/contract.ts';
import { type ChangeSource, type ControllerHandle, createController } from '../../store.ts';
import { renderButton } from '../button/button.ts';
import {
  type DialogApi,
  type DialogChangeReason,
  type DialogOptions,
  type DialogRenderOptions,
  renderDialog,
} from '../dialog/dialog.ts';

export type AlertDialogChangeReason = DialogChangeReason;

export interface AlertDialogActionDetails {
  readonly source: ChangeSource;
  readonly cancel: () => void;
}

interface AlertDialogApi extends DialogApi {
  readonly cancel: (source?: ChangeSource) => boolean;
  readonly confirm: (source?: ChangeSource) => Promise<boolean> | boolean;
  readonly isPending: () => boolean;
}

export type AlertDialogController = ControllerHandle<AlertDialogApi>;

export interface AlertDialogOptions extends Omit<DialogOptions, 'controller' | 'hasFooter'> {
  readonly cancelLabel?: string | undefined;
  readonly confirmLabel?: string | undefined;
  readonly showSymbol?: boolean | undefined;
  readonly tone?: KitTone | undefined;
  readonly cancelDisabled?: boolean | undefined;
  readonly confirmDisabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly closeOnConfirm?: boolean | undefined;
  readonly onCancel?: ((details: AlertDialogActionDetails) => void) | undefined;
  readonly onConfirm?: ((details: AlertDialogActionDetails) => unknown) | undefined;
  readonly controller?: AlertDialogController | undefined;
}

export interface AlertDialogPartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly dismissOnEscape: boolean;
  readonly dismissOnOutsidePress: boolean;
  readonly showCloseButton: boolean;
  readonly tone: KitTone;
}

type AlertDialogStoreState = PopupStateSlice &
  ReturnType<typeof extractFlags> & { readonly confirmPending: boolean };

export interface AlertDialogRenderOptions
  extends Omit<DialogRenderOptions, 'role' | 'footerZone' | 'controller' | 'instance'>,
    Omit<
      AlertDialogOptions,
      keyof DialogOptions | 'hasTrigger' | 'hasTitle' | 'hasDescription' | 'hasBody'
    > {
  readonly symbolIcon?: string | undefined;
  readonly symbolText?: string | undefined;
  readonly symbolZone?: NativeElement | null | undefined;
  readonly focusableWhenDisabled?: boolean | undefined;
  readonly controller?: AlertDialogController | undefined;
  readonly instance?: ReturnType<typeof alertDialogPrimitive.create> | undefined;
}

export const alertDialogPrimitive = definePrimitive({
  name: 'alert-dialog',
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
    cancelLabel: 'string',
    confirmLabel: 'string',
    closeLabel: 'string',
    showCloseButton: 'boolean',
    containFocus: 'boolean',
    showSymbol: 'boolean',
    tone: 'string',
    cancelDisabled: 'boolean',
    confirmDisabled: 'boolean',
    pending: 'boolean',
    closeOnConfirm: 'boolean',
    hasTrigger: 'boolean',
    hasTitle: 'boolean',
    hasDescription: 'boolean',
    hasBody: 'boolean',
    returnFocusTarget: 'string',
    onReturnFocus: 'callback',
    onCancel: 'callback',
    onConfirm: 'action',
    controller: 'value',
  },
  controlled: ['open'],
  state: buildInitialState,
  sync: (o: AlertDialogOptions): Partial<AlertDialogStoreState> => ({
    ...syncPopupState({ ...o, dismissOnOutsidePress: o.dismissOnOutsidePress === true }),
    ...(o.returnFocusTarget !== undefined ? { returnFocusTarget: o.returnFocusTarget } : {}),
    ...extractFlags(o),
  }),
  api: (context): AlertDialogApi => {
    let alive = true;
    let activeRun = 0;
    context.onDestroy(() => {
      alive = false;
      activeRun += 1;
    });
    const popup = createPopup(context, {
      onReturnFocus: (targetId) => context.options().onReturnFocus?.(targetId),
    });
    const isPending = () => isBusy(context.store.get());
    const runDecision = (
      kind: 'cancel' | 'confirm',
      source: ChangeSource = 'pointer',
    ): Promise<boolean> | boolean => {
      const s = context.store.get();
      const blocked = kind === 'cancel' ? s.cancelDisabled : s.confirmDisabled;
      if (!popup.isOpen() || s.disabled || blocked || isBusy(s)) return false;
      let prevented = false;
      const details: AlertDialogActionDetails = {
        source,
        cancel: () => {
          prevented = true;
        },
      };
      const opts = context.options();
      const result = kind === 'cancel' ? opts.onCancel?.(details) : opts.onConfirm?.(details);
      if (kind === 'confirm' && isPromiseLike(result)) {
        activeRun += 1;
        const runId = activeRun;
        context.store.set({ confirmPending: true });
        return Promise.resolve(result).then(
          () => {
            if (!alive || runId !== activeRun) return false;
            context.store.set({ confirmPending: false });
            if (prevented || context.options().closeOnConfirm === false) return false;
            return popup.closePopup('close-press', source);
          },
          (err: unknown) => {
            if (alive && runId === activeRun) context.store.set({ confirmPending: false });
            throw err;
          },
        );
      }
      if (prevented || (kind === 'confirm' && opts.closeOnConfirm === false)) return false;
      return popup.closePopup('close-press', source);
    };
    return {
      isOpen: popup.isOpen,
      setOpen: popup.setOpen,
      open: popup.openPopup,
      close: popup.closePopup,
      toggle: popup.togglePopup,
      handleTriggerKeyDown: (ev, inv) =>
        isPending() ? false : popup.handleTriggerKeyDown(ev, inv),
      handleSurfaceKeyDown: (ev) => (isPending() ? false : popup.handleSurfaceKeyDown(ev)),
      handleOutsidePress: () => (isPending() ? false : popup.handleOutsidePress()),
      cancel: (source) => runDecision('cancel', source) === true,
      confirm: (source) => runDecision('confirm', source),
      isPending,
    };
  },
  slots: (slot) => {
    const mk = (present: (s: AlertDialogStoreState) => boolean) =>
      slot<BaseSlotProps, AlertDialogPartState>({ present, state: projectState });
    const isOpen = (s: AlertDialogStoreState) => s.open;
    return {
      root: slot<BaseSlotProps, AlertDialogPartState>({
        state: projectState,
        attrs: (s, { id }) => ({
          id: `${id}-root`,
          'data-state': s.open ? 'open' : 'closed',
          'data-tone': s.tone,
          ...(isBusy(s) ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
          ...(s.disabled ? { 'data-disabled': '' } : {}),
        }),
      }),
      trigger: slot<BaseSlotProps, AlertDialogPartState>({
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
      veil: slot<BaseSlotProps, AlertDialogPartState>({
        present: isOpen,
        state: projectState,
        attrs: (s, { id }) => ({
          id: `${id}-veil`,
          'data-state': 'open',
          'data-dismissible': s.dismissOnOutsidePress && !isBusy(s) ? 'true' : 'false',
        }),
        press: ({ state, api }) => {
          if (state.dismissOnOutsidePress) api.handleOutsidePress();
        },
      }),
      panel: slot<BaseSlotProps, AlertDialogPartState>({
        role: 'alertdialog',
        present: isOpen,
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
            : s.ariaLabel
              ? { 'aria-label': s.ariaLabel }
              : {}),
          ...(s.hasDescription ? { 'aria-describedby': `${id}-description` } : {}),
          'data-dismissible': s.dismissOnEscape && !isBusy(s) ? 'true' : 'false',
          'data-tone': s.tone,
          'data-state': 'open',
        }),
      }),
      symbol: slot<BaseSlotProps, AlertDialogPartState>({
        role: 'presentation',
        present: (s) => s.open && s.showSymbol,
        state: projectState,
        attrs: (s, { id }) => ({ id: `${id}-symbol`, 'aria-hidden': 'true', 'data-tone': s.tone }),
      }),
      header: mk((s) => s.open && (s.hasTitle || s.showSymbol || s.showCloseButton)),
      title: slot<BaseSlotProps, AlertDialogPartState>({
        role: 'heading',
        present: (s) => s.open && s.hasTitle,
        state: projectState,
        attrs: (s, { id }) => ({ id: `${id}-title`, 'aria-level': String(s.headingLevel) }),
      }),
      description: slot<BaseSlotProps, AlertDialogPartState>({
        present: (s) => s.open && s.hasDescription,
        state: projectState,
        attrs: (_s, { id }) => ({ id: `${id}-description` }),
      }),
      body: mk((s) => s.open && s.hasBody),
      footer: mk(isOpen),
      cancelAction: slot<BaseSlotProps, AlertDialogPartState>({
        present: isOpen,
        state: projectState,
        attrs: (s, { id }) => ({
          id: `${id}-cancel-action`,
          ...(s.disabled || s.cancelDisabled || isBusy(s) ? { 'data-disabled': '' } : {}),
        }),
      }),
      confirmAction: slot<BaseSlotProps, AlertDialogPartState>({
        present: isOpen,
        state: projectState,
        attrs: (s, { id }) => ({
          id: `${id}-confirm-action`,
          'data-tone': s.tone,
          ...(isBusy(s) ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
          ...(s.disabled || s.confirmDisabled ? { 'data-disabled': '' } : {}),
        }),
      }),
    };
  },
  agent: { actions: ['open', 'close', 'toggle', 'cancel', 'confirm'] },
});

/** Creates an external imperative controller for an `alert-dialog` instance. */
export function createAlertDialogController(): AlertDialogController {
  return createController<AlertDialogApi>();
}

/** Renders an `alert-dialog` component by composing `renderDialog` and `renderButton`. */
export function renderAlertDialog(
  context: KitRenderContext | undefined,
  options: AlertDialogRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    symbolIcon,
    symbolText,
    symbolZone,
    focusableWhenDisabled,
    instance: explicitInstance,
    defaultOpen: _defaultOpen,
    onReturnFocus,
    onOpenChange: _onOpenChange,
    controller: _controller,
    cancelLabel: _cancelLabel,
    confirmLabel: _confirmLabel,
    showSymbol: _showSymbol,
    cancelDisabled: _cancelDisabled,
    confirmDisabled: _confirmDisabled,
    pending: _pending,
    closeOnConfirm: _closeOnConfirm,
    onCancel: _onCancel,
    onConfirm: _onConfirm,
    ...dialogProps
  } = options;
  const hasTrigger = options.triggerLabel !== undefined || Boolean(options.triggerZone);
  const hasTitle = Boolean(options.titleZone) || (options.title?.trim().length ?? 0) > 0;
  const hasDescription =
    Boolean(options.descriptionZone) || (options.description?.trim().length ?? 0) > 0;
  const hasBody =
    options.bodyZone !== undefined &&
    options.bodyZone !== null &&
    (!Array.isArray(options.bodyZone) || options.bodyZone.some(Boolean));

  const instance = mountPrimitive(
    alertDialogPrimitive,
    {
      ...options,
      hasTrigger,
      hasTitle,
      hasDescription,
      hasBody,
      onReturnFocus: (targetId) => {
        restoreTriggerFocus(env.host, targetId);
        onReturnFocus?.(targetId);
      },
    },
    env,
    explicitInstance,
  );

  const s = instance.getState();
  const busy = isBusy(s);
  const density = options.density ?? env.density;
  const shared = { instance, context, tone: s.tone, density, size: options.size };
  const customSymbol =
    symbolZone ??
    (symbolIcon !== undefined
      ? svg(symbolIcon).size(env.tokens.control.iconSm)
      : symbolText || undefined);
  const symbolEl = renderPart({
    ...shared,
    part: instance.part('symbol'),
    container: 'row',
    ...(customSymbol !== undefined ? { children: [customSymbol] } : { glyphOrientation: 'right' }),
  });

  const titleNode = options.titleZone ?? (s.title.length > 0 ? s.title : null);
  const headerTitleZone =
    symbolEl !== null && titleNode !== null
      ? h_flex()
          .id(`${options.id}-title-row`)
          .w_full()
          .items_center()
          .gap(env.tokens.space.s8)
          .children([
            symbolEl,
            div()
              .id(`${options.id}-title-text`)
              .flex_1()
              .min_w(env.tokens.space.s0)
              .truncate()
              .child(titleNode),
          ])
      : (titleNode ?? symbolEl);

  const extPending = s.pending && !s.confirmPending;
  const pendingMark = extPending
    ? renderSlotPendingMark(env, {
        component: 'alert-dialog',
        part: 'confirmAction',
        tone: s.tone,
        density,
        states: ['busy'],
      })
    : null;

  const cancelEl = s.open
    ? renderPart({
        ...shared,
        part: instance.part('cancelAction'),
        container: 'row',
        children: [
          renderButton(context, {
            id: `${options.id}-cancel`,
            label: s.cancelLabel,
            variant: 'outline',
            tone: 'neutral',
            density,
            disabled: s.disabled || s.cancelDisabled || busy,
            focusableWhenDisabled,
            onPress: (d) => {
              instance.api.cancel(d.source);
            },
          }),
        ],
      })
    : null;

  const confirmEl = s.open
    ? renderPart({
        ...shared,
        part: instance.part('confirmAction'),
        container: 'row',
        children: [
          renderButton(context, {
            id: `${options.id}-confirm`,
            label: s.confirmLabel,
            variant: 'solid',
            tone: s.tone,
            density,
            disabled: s.disabled || s.confirmDisabled || extPending,
            focusableWhenDisabled: focusableWhenDisabled || extPending,
            leadingZone: pendingMark,
            onPress: (d) => instance.api.confirm(d.source),
          }),
        ],
      })
    : null;

  const triggerAddr = formatPartAddress(options.id, 'trigger', '');
  const dialogEl = renderDialog(context, {
    ...dialogProps,
    role: 'alertdialog',
    open: s.open,
    containFocus: s.containFocus,
    dismissOnEscape: s.dismissOnEscape && !busy,
    dismissOnOutsidePress: s.dismissOnOutsidePress && !busy,
    showCloseButton: s.showCloseButton,
    closeLabel: s.closeLabel,
    title: hasTitle ? s.title : undefined,
    titleZone: headerTitleZone,
    description: s.description.length > 0 ? s.description : undefined,
    ariaLabel: s.ariaLabel,
    headingLevel: s.headingLevel,
    footerZone: [cancelEl, confirmEl],
    tone: s.tone,
    density,
    onOpenChange: (nextOpen, details) => {
      const viaTrigger =
        hasTrigger && (details.reason === 'trigger-press' || details.reason === 'trigger-key');
      const ok = nextOpen
        ? instance.api.open(details.reason, details.source, viaTrigger ? triggerAddr : undefined)
        : instance.api.close(details.reason, details.source);
      if (!ok) details.cancel();
    },
  });

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      children: [dialogEl],
    }) ?? div().id(`${options.id}-root`)
  );
}

function buildInitialState(options: AlertDialogOptions): AlertDialogStoreState {
  const popupSlice = initialPopupState({
    ...options,
    dismissOnOutsidePress: options.dismissOnOutsidePress === true,
  });
  const flags = extractFlags(options);
  const returnFocusTarget =
    options.returnFocusTarget ??
    (popupSlice.open && flags.hasTrigger && options.id !== undefined
      ? formatPartAddress(options.id, 'trigger', '')
      : null);
  return {
    ...popupSlice,
    returnFocusTarget,
    ...flags,
    confirmPending: false,
  };
}

function extractFlags(o: AlertDialogOptions) {
  const title = o.title?.trim() ?? '';
  const description = o.description?.trim() ?? '';
  const lvl = o.headingLevel;
  return {
    title,
    description,
    ariaLabel: o.ariaLabel?.trim() || undefined,
    headingLevel:
      typeof lvl === 'number' && Number.isFinite(lvl)
        ? Math.min(6, Math.max(1, Math.round(lvl)))
        : 2,
    cancelLabel: o.cancelLabel?.trim() || 'Cancel',
    confirmLabel: o.confirmLabel?.trim() || 'Confirm',
    closeLabel: o.closeLabel?.trim() || 'Close alert dialog',
    showCloseButton: o.showCloseButton === true,
    containFocus: o.containFocus !== false,
    showSymbol: o.showSymbol !== false,
    tone: o.tone ?? ('danger' as const),
    cancelDisabled: o.cancelDisabled === true,
    confirmDisabled: o.confirmDisabled === true,
    pending: o.pending === true,
    hasTrigger: o.hasTrigger ?? o.triggerLabel !== undefined,
    hasTitle: o.hasTitle ?? title.length > 0,
    hasDescription: o.hasDescription ?? description.length > 0,
    hasBody: o.hasBody === true,
  };
}

function isBusy(s: AlertDialogStoreState): boolean {
  return s.pending || s.confirmPending;
}

function projectState(s: AlertDialogStoreState): AlertDialogPartState {
  return {
    open: s.open,
    disabled: s.disabled,
    pending: isBusy(s),
    dismissOnEscape: s.dismissOnEscape,
    dismissOnOutsidePress: s.dismissOnOutsidePress,
    showCloseButton: s.showCloseButton,
    tone: s.tone,
  };
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof (value as { then: unknown }).then === 'function'
  );
}
