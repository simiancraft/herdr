/**
 * Pure popup and overlay open/close/dismiss behavior (`createPopup`).
 *
 * Zero host imports. Coordinates controlled and uncontrolled `open` state,
 * cancelable `ChangeDetails` with explicit open/dismiss reasons, outside-press
 * and `Escape` dismissal guards, and focus restoration to the invoking trigger
 * when closing via keyboard or explicit confirmation/cancel controls.
 */

import type { KitKeyEvent, PrimitiveContext } from '../define-primitive.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  createChange,
} from '../store.ts';

export type PopupAnchor =
  | 'top_left'
  | 'top_right'
  | 'bottom_left'
  | 'bottom_right'
  | 'top_center'
  | 'bottom_center'
  | 'left_center'
  | 'right_center';

export type PopupChangeReason =
  | 'trigger-press'
  | 'trigger-key'
  | 'hover-open'
  | 'hover-close'
  | 'escape-key'
  | 'outside-press'
  | 'item-select'
  | 'close-press'
  | 'imperative';

export interface PopupBehaviorOptions {
  readonly open?: boolean | undefined;
  readonly defaultOpen?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly dismissOnEscape?: boolean | undefined;
  readonly dismissOnOutsidePress?: boolean | undefined;
  readonly anchor?: PopupAnchor | undefined;
  readonly onOpenChange?:
    | ((open: boolean, details: ChangeDetails<PopupChangeReason>) => void)
    | undefined;
}

export interface PopupStateSlice {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly dismissOnEscape: boolean;
  readonly dismissOnOutsidePress: boolean;
  readonly anchor: PopupAnchor;
  readonly returnFocusTarget: string | null;
  readonly lastCloseReason: PopupChangeReason | null;
}

export interface PopupBehaviorConfig {
  readonly openOnArrowKeys?: boolean | undefined;
  readonly onReturnFocus?: ((targetId: string) => void) | undefined;
}

export interface PopupBehavior {
  readonly isOpen: () => boolean;
  readonly setOpen: (
    next: boolean,
    details?: ChangeDispatchOptions<PopupChangeReason>,
    invokerTargetId?: string,
  ) => boolean;
  readonly openPopup: (
    reason?: PopupChangeReason,
    source?: ChangeSource,
    invokerTargetId?: string,
  ) => boolean;
  readonly closePopup: (reason?: PopupChangeReason, source?: ChangeSource) => boolean;
  readonly togglePopup: (
    reason?: PopupChangeReason,
    source?: ChangeSource,
    invokerTargetId?: string,
  ) => boolean;
  readonly handleTriggerKeyDown: (event: KitKeyEvent, invokerTargetId?: string) => boolean;
  readonly handleSurfaceKeyDown: (event: KitKeyEvent) => boolean;
  readonly handleOutsidePress: () => boolean;
}

const FOCUS_RETURN_REASONS: ReadonlySet<PopupChangeReason> = new Set([
  'escape-key',
  'item-select',
  'close-press',
  'trigger-key',
]);

/**
 * Produces initial state slice for `createPopup`.
 */
export function initialPopupState(
  options: PopupBehaviorOptions,
  defaultAnchor: PopupAnchor = 'bottom_left',
): PopupStateSlice {
  return {
    open: options.open ?? options.defaultOpen ?? false,
    disabled: options.disabled === true,
    dismissOnEscape: options.dismissOnEscape !== false,
    dismissOnOutsidePress: options.dismissOnOutsidePress !== false,
    anchor: options.anchor ?? defaultAnchor,
    returnFocusTarget: null,
    lastCloseReason: null,
  };
}

/**
 * Synchronizes `PopupStateSlice` when options update.
 */
export function syncPopupState(
  options: PopupBehaviorOptions,
  defaultAnchor: PopupAnchor = 'bottom_left',
): Partial<PopupStateSlice> {
  return {
    ...(options.open !== undefined ? { open: options.open } : {}),
    disabled: options.disabled === true,
    dismissOnEscape: options.dismissOnEscape !== false,
    dismissOnOutsidePress: options.dismissOnOutsidePress !== false,
    anchor: options.anchor ?? defaultAnchor,
  };
}

/**
 * Creates a reusable headless popup/layer controller bound to a primitive context.
 */
export function createPopup<Options extends PopupBehaviorOptions, State extends PopupStateSlice>(
  context: Pick<PrimitiveContext<Options, State>, 'store' | 'options' | 'isControlled'> &
    Partial<Pick<PrimitiveContext<Options, State>, 'onOptions'>>,
  config?: PopupBehaviorConfig,
): PopupBehavior {
  const change = createChange(context);
  const openOnArrows = config?.openOnArrowKeys === true;

  const isOpen = (): boolean => change.latest('open');

  const setOpen = (
    next: boolean,
    details?: ChangeDispatchOptions<PopupChangeReason>,
    invokerTargetId?: string,
  ): boolean => {
    const snap = context.store.get();
    if (next && snap.disabled) {
      return false;
    }
    const reason: PopupChangeReason = details?.reason ?? 'imperative';
    if (next) {
      context.store.set({
        returnFocusTarget: invokerTargetId ?? null,
      } as unknown as Partial<State>);
    }
    const prevTarget = context.store.get().returnFocusTarget;
    const committed = change('open', next as State['open'], {
      reason,
      source: details?.source,
    });
    if (committed) {
      context.store.set({
        lastCloseReason: next ? null : reason,
      } as unknown as Partial<State>);
    }
    if (committed && !next && prevTarget !== null && FOCUS_RETURN_REASONS.has(reason)) {
      config?.onReturnFocus?.(prevTarget);
    }
    return committed;
  };

  const openPopup = (
    reason: PopupChangeReason = 'imperative',
    source: ChangeSource = 'programmatic',
    invokerTargetId?: string,
  ): boolean => setOpen(true, { reason, source }, invokerTargetId);

  const closePopup = (
    reason: PopupChangeReason = 'imperative',
    source: ChangeSource = 'programmatic',
  ): boolean => setOpen(false, { reason, source });

  const togglePopup = (
    reason: PopupChangeReason = 'trigger-press',
    source: ChangeSource = 'pointer',
    invokerTargetId?: string,
  ): boolean =>
    isOpen() ? closePopup(reason, source) : openPopup(reason, source, invokerTargetId);

  const handleTriggerKeyDown = (event: KitKeyEvent, invokerTargetId?: string): boolean => {
    const snap = context.store.get();
    if (snap.disabled) return false;
    if (event.key === 'Escape' && isOpen() && snap.dismissOnEscape) {
      event.stopPropagation();
      return closePopup('escape-key', 'keyboard');
    }
    if (openOnArrows && !isOpen() && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.stopPropagation();
      return openPopup('trigger-key', 'keyboard', invokerTargetId);
    }
    return false;
  };

  const handleSurfaceKeyDown = (event: KitKeyEvent): boolean => {
    const snap = context.store.get();
    if (event.key === 'Escape' && isOpen() && snap.dismissOnEscape) {
      event.stopPropagation();
      return closePopup('escape-key', 'keyboard');
    }
    return false;
  };

  const handleOutsidePress = (): boolean => {
    const snap = context.store.get();
    if (!(isOpen() && snap.dismissOnOutsidePress)) {
      return false;
    }
    return closePopup('outside-press', 'pointer');
  };

  return {
    isOpen,
    setOpen,
    openPopup,
    closePopup,
    togglePopup,
    handleTriggerKeyDown,
    handleSurfaceKeyDown,
    handleOutsidePress,
  };
}
