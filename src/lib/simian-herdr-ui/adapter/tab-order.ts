/**
 * Render-pass tab-stop registry, modal-layer keyboard focus containment, and
 * open-layer Escape routing (`createTabOrderCoordinator`) for `simian-herdr-ui`.
 *
 * Tracks ordered focusable part addresses across each GPUI render pass,
 * prunes unmounted eager zones via `WeakMap` element metadata, restricts
 * `Tab` / `Shift+Tab` traversal (with wraparound, post-render initial focus,
 * and opener focus return) to the topmost open modal layer when active, and
 * dispatches `Escape` to the topmost open kit layer before host fallbacks.
 */

import type { AsyncContext, Context, FocusHandle } from 'gpui-kit';
import type { Drawing } from './cut-render.ts';

export type KitTabMoveResult = 'moved' | 'leave-start' | 'leave-end' | 'none';

export interface KitTabStopRegistration {
  readonly address: string;
  readonly isTextEditor?: boolean | undefined;
  readonly onFocus?: ((cx: Context | AsyncContext) => void) | undefined;
  readonly onBlur?: (() => void) | undefined;
}

export interface KitModalLayerRegistration {
  readonly id: string;
  readonly addresses: readonly string[];
  readonly fallbackAddress?: string | undefined;
  readonly nestedModalIds?: readonly string[] | undefined;
}

export interface KitEscapeLayerRegistration {
  readonly id: string;
  readonly onEscape: () => boolean;
  readonly blocksUnderlying?: boolean | undefined;
  readonly nestedIds?: readonly string[] | undefined;
}

export interface TabOrderDependencies {
  readonly ensureFocusHandle: (partAddress: string, cx: Context | AsyncContext) => FocusHandle;
  readonly getFocusHandle: (partAddress: string) => FocusHandle | undefined;
  readonly hasNativeEditor: (partAddress: string) => boolean;
  readonly blurNativeEditors: (partAddress: string) => void;
  /** The render that runs now, or null where nobody can say whether it came to its end. */
  readonly currentDrawing: () => Drawing | null;
}

export interface TabOrderCoordinator {
  readonly focusPart: (partAddress: string, cx?: Context | AsyncContext) => void;
  /** For a press, which calls the part's `onFocus` itself. */
  readonly focusPressedPart: (partAddress: string, cx: Context) => void;
  readonly requestFocus: (partAddress: string) => void;
  readonly focusEditorPart: (partAddress: string) => void;
  readonly blurPart: (partAddress: string) => void;
  readonly clearFocus: () => void;
  readonly isPartFocused: (partAddress: string) => boolean;
  readonly focusedPartAddress: () => string | null;
  readonly hasFocusedPart: () => boolean;
  readonly beginTabOrderPass: () => void;
  readonly renderPassCount: () => number;
  readonly registerTabStop: (stop: KitTabStopRegistration) => void;
  readonly unregisterTabStops: (addresses: readonly string[]) => void;
  readonly registerModalLayer: (layer: KitModalLayerRegistration) => void;
  readonly releaseModalLayer: (layerId: string, restoreFocus?: boolean) => void;
  readonly hasActiveModalLayer: () => boolean;
  readonly activeTabStopAddresses: () => readonly string[];
  readonly registerEscapeLayer: (layer: KitEscapeLayerRegistration) => void;
  readonly releaseEscapeLayer: (layerId: string) => void;
  readonly registerPartEscapeHandler: (partAddress: string, onEscape: () => boolean) => void;
  readonly handleEscape: () => boolean;
  /** Asks only the part with the keys, and no open dialog or drawer. */
  readonly handlePartEscape: () => boolean;
  /**
   * Forgets a part that had the keys when a finished drawing no longer showed it, and says how the
   * keys had come to it. Herdr gives them to nobody then. Null when they may be elsewhere: a drawing
   * was cut since the part surely had them, that is too long ago, or the part had lost them before.
   */
  readonly dropGoneFocus: () => 'press' | 'keyboard' | null;
  readonly requestFocusSync: () => void;
  /** A pressed part has the focus, and no drawing has tied it to its handle yet. */
  readonly isFocusSyncPending: () => boolean;
  /**
   * The drawing that runs ties the part to its focus handle. Once it is finished and a pressed part
   * had the keys in it, nothing is pending any more: to focus that part again later could take them
   * back from something pressed since. A part that a popup gives the focus to is not focused again
   * either.
   */
  readonly settleFocusSync: (partAddress: string) => void;
  readonly consumePendingFocusSync: (cx: Context | AsyncContext) => boolean;
  readonly reassertActiveFocus: (cx: Context | AsyncContext) => void;
  readonly focusBoundary: (edge: 'first' | 'last', cx: Context | AsyncContext) => boolean;
  readonly moveFocus: (direction: 'next' | 'prev', cx: Context | AsyncContext) => KitTabMoveResult;
  readonly reset: () => void;
}

interface KnownModalRecord {
  readonly openSeq: number;
  readonly openerAddress: string | null;
  lastAddresses: readonly string[];
}

interface ActiveModalLayer {
  readonly id: string;
  readonly openSeq: number;
  readonly addresses: readonly string[];
  readonly nestedModalIds: readonly string[];
}

interface ActiveEscapeLayer {
  readonly id: string;
  readonly openSeq: number;
  readonly passOrder: number;
  readonly blocksUnderlying: boolean;
  readonly nestedIds: readonly string[];
  readonly onEscape: () => boolean;
}

/**
 * Once a part has lost the keys, nothing tells whether nobody has them or something else. So it
 * counts only this long after the last moment when it surely had them.
 */
const GONE_KEYS_MS = 300;

const EMPTY_ADDRESSES: readonly string[] = [];
const EMPTY_ESCAPE_HANDLERS: readonly (() => boolean)[] = [];
const ELEMENT_TAB_STOPS = new WeakMap<object, readonly string[]>();
const ELEMENT_MODAL_IDS = new WeakMap<object, readonly string[]>();
const ELEMENT_ESCAPE_HANDLERS = new WeakMap<object, readonly (() => boolean)[]>();

/**
 * Associates ordered tab-stop addresses with a rendered `NativeElement` so
 * parent containers can prune unmounted eager zones or scope modal tab traps
 * without relying on JS child-node introspection.
 */
export function recordElementTabStops(
  element: object,
  ownAddress: string | null,
  children?: readonly unknown[],
): void {
  const childStops = children !== undefined ? collectZoneTabStops(children) : EMPTY_ADDRESSES;
  if (ownAddress === null && childStops.length === 0) {
    ELEMENT_TAB_STOPS.set(element, EMPTY_ADDRESSES);
    return;
  }
  const merged: string[] = [];
  if (ownAddress !== null) {
    merged.push(ownAddress);
  }
  for (const addr of childStops) {
    if (!merged.includes(addr)) {
      merged.push(addr);
    }
  }
  ELEMENT_TAB_STOPS.set(element, merged);
}

/**
 * Associates open modal layer IDs beneath `element` so ancestor modals yield
 * keyboard containment to nested descendant modals.
 */
export function recordElementModalLayer(
  element: object,
  ownModalId: string | null,
  children?: readonly unknown[],
): void {
  const childIds = children !== undefined ? collectZoneModalIds(children) : EMPTY_ADDRESSES;
  if (ownModalId === null && childIds.length === 0) {
    return;
  }
  const merged: string[] = [];
  if (ownModalId !== null) {
    merged.push(ownModalId);
  }
  for (const id of childIds) {
    if (!merged.includes(id)) {
      merged.push(id);
    }
  }
  ELEMENT_MODAL_IDS.set(element, merged);
}

/**
 * Associates `Escape` dismissal callbacks beneath `element` so anchored popups
 * can forward host-level `Escape` actions to their active surface or trigger.
 */
export function recordElementEscapeHandler(
  element: object,
  ownHandler: (() => boolean) | null,
  children?: readonly unknown[],
): void {
  const childHandlers =
    children !== undefined ? collectZoneEscapeHandlers(children) : EMPTY_ESCAPE_HANDLERS;
  if (ownHandler === null && childHandlers.length === 0) {
    return;
  }
  const merged: (() => boolean)[] = [];
  if (ownHandler !== null) {
    merged.push(ownHandler);
  }
  for (const fn of childHandlers) {
    if (!merged.includes(fn)) {
      merged.push(fn);
    }
  }
  ELEMENT_ESCAPE_HANDLERS.set(element, merged);
}

/**
 * Collects ordered tab-stop part addresses recorded beneath `zone`.
 */
export function collectZoneTabStops(zone: unknown): readonly string[] {
  return [...collectRecorded(zone, ELEMENT_TAB_STOPS, false, new Set())];
}

/**
 * Collects open modal layer IDs recorded beneath `zone`.
 */
export function collectZoneModalIds(zone: unknown): readonly string[] {
  return [...collectRecorded(zone, ELEMENT_MODAL_IDS, true, new Set())];
}

/**
 * Collects `Escape` callbacks recorded beneath `zone` (surface before trigger).
 */
export function collectZoneEscapeHandlers(zone: unknown): readonly (() => boolean)[] {
  return [...collectRecorded(zone, ELEMENT_ESCAPE_HANDLERS, false, new Set())];
}

/**
 * Creates a retained tab-order, modal-layer, and Escape-routing coordinator for a `KitHost`.
 */
export function createTabOrderCoordinator(deps: TabOrderDependencies): TabOrderCoordinator {
  const tabStops: KitTabStopRegistration[] = [];
  const tabStopIndices = new Map<string, number>();
  const modalLayers: ActiveModalLayer[] = [];
  const knownModals = new Map<string, KnownModalRecord>();
  const escapeLayers: ActiveEscapeLayer[] = [];
  const knownEscapeSeqs = new Map<string, number>();
  const partEscapeHandlers = new Map<string, () => boolean>();
  let passCount = 0;
  let nextLayerSeq = 1;
  let pendingFocusSync = false;
  let pendingBlurAddress: string | null = null;
  let activeFocusAddress: string | null = null;
  let pressedAddress: string | null = null;
  /** The parts that the last finished drawing tied to their focus handles; they keep the keys. */
  let tiedAddresses = new Set<string>();
  /** The drawing after it. Herdr shows nothing of one that it cuts, so that one ties no part. */
  let drawing: Drawing | null = null;
  let drawnAddresses = new Set<string>();
  /** The part that had the keys in that drawing. */
  let shownAddress: string | null = null;
  /** The part that still needs the keys: it has not got them yet, or was not tied when it did. */
  let owedAddress: string | null = null;
  /** The part that had the keys when a drawing began; kept while the drawings do not show it. */
  let heldAddress: string | null = null;
  /** When the part surely had the keys last; long ago once a drawing was cut since. */
  let sureAtMs = Number.NEGATIVE_INFINITY;
  /** The drawing before a press or a request gave the part its keys. */
  let givenAfter: Drawing | null = null;
  /** The drawing that began while the part had the keys. Nothing takes them while it runs. */
  let sureDrawing: Drawing | null = null;

  const noteGiven = (): void => {
    sureAtMs = Date.now();
    givenAfter = drawing;
  };

  const settleDrawing = (): void => {
    if (drawing?.isFinished !== true) return;
    if (drawing === sureDrawing) sureAtMs = drawing.finishedAtMs ?? sureAtMs;
    drawing = null;
    [tiedAddresses, drawnAddresses] = [drawnAddresses, tiedAddresses];
    // A text field has no focus handle here; the first drawing with its editor ties it.
    const isTiedField =
      owedAddress !== null &&
      !pendingFocusSync &&
      deps.hasNativeEditor(owedAddress) &&
      tabStopIndices.has(owedAddress);
    if (isTiedField) owedAddress = null;
    if (shownAddress === null) return;
    if (shownAddress === owedAddress) owedAddress = null;
    const isPressed = shownAddress === pressedAddress && shownAddress === activeFocusAddress;
    if (isPressed && pendingBlurAddress === null) pendingFocusSync = false;
  };

  const giveKeys = (address: string, handle: FocusHandle): void => {
    handle.focus();
    owedAddress = tiedAddresses.has(address) ? null : address;
  };

  const noteDrawing = (): void => {
    const next = deps.currentDrawing();
    if (next === null || next === drawing) return;
    settleDrawing();
    if (drawing !== null && drawing !== givenAfter) sureAtMs = Number.NEGATIVE_INFINITY;
    drawing = next;
    drawnAddresses.clear();
    shownAddress = null;
  };

  const noteHeldKeys = (): void => {
    const address = activeFocusAddress;
    // After a cut drawing the sync may have focused a part that is gone, so the handle proves nothing.
    const isSure =
      address !== null &&
      deps.getFocusHandle(address)?.is_focused() === true &&
      (tiedAddresses.has(address) || sureAtMs !== Number.NEGATIVE_INFINITY);
    const hasKeys = isSure || (address !== null && address === owedAddress);
    if (isSure) {
      sureAtMs = Date.now();
      sureDrawing = drawing;
    }
    // A part that was drawn and has lost the keys since lost them to something else.
    if (hasKeys || (address !== null && tabStopIndices.has(address))) {
      heldAddress = hasKeys ? address : null;
    }
  };

  const resolveActiveFocusAddress = (): string | null => {
    settleDrawing();
    if (activeFocusAddress === null) {
      return null;
    }
    if (pendingFocusSync) {
      return activeFocusAddress;
    }
    if (deps.hasNativeEditor(activeFocusAddress)) {
      return activeFocusAddress;
    }
    const handle = deps.getFocusHandle(activeFocusAddress);
    if (handle !== undefined && !handle.is_focused()) {
      return null;
    }
    return activeFocusAddress;
  };

  const notifyTabStopBlur = (address: string): void => {
    const idx = tabStopIndices.get(address);
    if (idx !== undefined) {
      tabStops[idx]?.onBlur?.();
    }
  };

  const clearFocus = (): void => {
    if (activeFocusAddress !== null) {
      const prev = activeFocusAddress;
      activeFocusAddress = null;
      deps.blurNativeEditors(prev);
      notifyTabStopBlur(prev);
    }
  };

  const activateTabStop = (
    stop: KitTabStopRegistration,
    cx: Context | AsyncContext,
    needsKeys = true,
  ): void => {
    const prev = resolveActiveFocusAddress();
    pressedAddress = null;
    activeFocusAddress = stop.address;
    if (prev !== null && prev !== stop.address) {
      deps.blurNativeEditors(prev);
      notifyTabStopBlur(prev);
    }
    if (stop.isTextEditor === true && stop.onFocus !== undefined) {
      if (!needsKeys) return;
      stop.onFocus(cx);
      owedAddress = stop.address;
    } else {
      const handle = deps.ensureFocusHandle(stop.address, cx);
      if (needsKeys) giveKeys(stop.address, handle);
      stop.onFocus?.(cx);
    }
  };

  // For a render: Herdr refuses .focus() there, and the drawing fails with it, so the focus
  // moves in consumePendingFocusSync, after the drawing.
  const requestFocus = (nextAddress: string): void => {
    settleDrawing();
    noteGiven();
    if (activeFocusAddress !== null && activeFocusAddress !== nextAddress) {
      pendingBlurAddress = activeFocusAddress;
    }
    pressedAddress = null;
    activeFocusAddress = nextAddress;
    owedAddress = nextAddress;
    pendingFocusSync = true;
  };

  const handlePartEscape = (): boolean => {
    const focused = resolveActiveFocusAddress();
    return focused !== null && partEscapeHandlers.get(focused)?.() === true;
  };

  const resolveTopModal = (): ActiveModalLayer | undefined => {
    if (modalLayers.length === 0) return undefined;
    if (modalLayers.length === 1) return modalLayers[0];
    let top = modalLayers[0];
    for (let i = 1; i < modalLayers.length; i += 1) {
      const candidate = modalLayers[i];
      if (candidate === undefined || top === undefined) continue;
      if (top.nestedModalIds.includes(candidate.id)) {
        top = candidate;
      } else if (candidate.nestedModalIds.includes(top.id)) {
        // Keep nested descendant modal on top of its ancestor modal.
      } else if (candidate.openSeq >= top.openSeq) {
        top = candidate;
      }
    }
    return top;
  };

  const resolveEffectiveTabStops = (): readonly KitTabStopRegistration[] => {
    const topModal = resolveTopModal();
    if (topModal === undefined) {
      return tabStops;
    }
    const out: KitTabStopRegistration[] = [];
    for (const addr of topModal.addresses) {
      const idx = tabStopIndices.get(addr);
      const stop = idx !== undefined ? tabStops[idx] : undefined;
      if (stop !== undefined) {
        out.push(stop);
      }
    }
    return out;
  };

  const finishPendingBlur = (): void => {
    if (pendingBlurAddress !== null && pendingBlurAddress !== activeFocusAddress) {
      deps.blurNativeEditors(pendingBlurAddress);
    }
    pendingBlurAddress = null;
  };

  const applyActiveFocus = (cx: Context | AsyncContext): void => {
    finishPendingBlur();
    if (activeFocusAddress === null) {
      return;
    }
    const idx = tabStopIndices.get(activeFocusAddress);
    const stop = idx !== undefined ? tabStops[idx] : undefined;
    // From a part that was tied when it got the keys, only a press or a key elsewhere takes them.
    const needsKeys = owedAddress === activeFocusAddress;
    if (stop !== undefined) {
      activateTabStop(stop, cx, needsKeys);
    } else if (needsKeys) {
      giveKeys(activeFocusAddress, deps.ensureFocusHandle(activeFocusAddress, cx));
    }
  };

  const focusPart = (partAddress: string, cx?: Context | AsyncContext): void => {
    settleDrawing();
    noteGiven();
    pressedAddress = null;
    if (activeFocusAddress !== null && activeFocusAddress !== partAddress) {
      deps.blurNativeEditors(activeFocusAddress);
    }
    activeFocusAddress = partAddress;
    const idx = tabStopIndices.get(partAddress);
    if (idx !== undefined && tabStops[idx]?.isTextEditor === true) {
      owedAddress = partAddress;
      return;
    }
    if (cx !== undefined) {
      giveKeys(partAddress, deps.ensureFocusHandle(partAddress, cx));
    } else {
      const existing = deps.getFocusHandle(partAddress);
      if (existing === undefined) owedAddress = partAddress;
      else giveKeys(partAddress, existing);
      pendingFocusSync = true;
    }
  };

  return {
    focusPart,
    focusPressedPart: (partAddress: string, cx: Context): void => {
      focusPart(partAddress, cx);
      // A popup closed from outside leaves one, and nothing else may come to end it.
      finishPendingBlur();
      pressedAddress = partAddress;
    },
    requestFocus,
    focusEditorPart: (partAddress: string) => {
      settleDrawing();
      owedAddress = null;
      if (activeFocusAddress !== null && activeFocusAddress !== partAddress) {
        deps.blurNativeEditors(activeFocusAddress);
      }
      activeFocusAddress = partAddress;
    },
    blurPart: (partAddress: string) => {
      if (activeFocusAddress === partAddress) {
        activeFocusAddress = null;
      }
    },
    clearFocus,
    isPartFocused: (partAddress: string): boolean => {
      const current = resolveActiveFocusAddress();
      if (current !== null) {
        return current === partAddress;
      }
      if (activeFocusAddress !== null) {
        return false;
      }
      const handle = deps.getFocusHandle(partAddress);
      return handle?.is_focused() === true;
    },
    focusedPartAddress: () => resolveActiveFocusAddress(),
    hasFocusedPart: () => resolveActiveFocusAddress() !== null,
    beginTabOrderPass: () => {
      noteDrawing();
      noteHeldKeys();
      passCount += 1;
      tabStops.length = 0;
      tabStopIndices.clear();
      modalLayers.length = 0;
      escapeLayers.length = 0;
      partEscapeHandlers.clear();
    },
    renderPassCount: () => passCount,
    registerTabStop: (stop: KitTabStopRegistration) => {
      const existingIdx = tabStopIndices.get(stop.address);
      if (existingIdx !== undefined) {
        if (tabStops[existingIdx]?.isTextEditor === true && stop.isTextEditor !== true) {
          return;
        }
        tabStops[existingIdx] = stop;
        return;
      }
      tabStopIndices.set(stop.address, tabStops.length);
      tabStops.push(stop);
    },
    unregisterTabStops: (addresses: readonly string[]) => {
      // They were built, and then nobody put them into the drawing.
      for (const address of addresses) drawnAddresses.delete(address);
      if (addresses.length === 0 || tabStops.length === 0) {
        return;
      }
      const removeSet = new Set(addresses);
      let writeIdx = 0;
      tabStopIndices.clear();
      for (let readIdx = 0; readIdx < tabStops.length; readIdx += 1) {
        const entry = tabStops[readIdx];
        if (entry !== undefined && !removeSet.has(entry.address)) {
          tabStopIndices.set(entry.address, writeIdx);
          tabStops[writeIdx] = entry;
          writeIdx += 1;
        }
      }
      tabStops.length = writeIdx;
    },
    registerModalLayer: (layer: KitModalLayerRegistration) => {
      const registeredSet = new Set(layer.addresses.filter((a) => tabStopIndices.has(a)));
      if (
        registeredSet.size === 0 &&
        layer.fallbackAddress !== undefined &&
        tabStopIndices.has(layer.fallbackAddress)
      ) {
        registeredSet.add(layer.fallbackAddress);
      }
      const effectiveAddresses = [...registeredSet];
      const nestedModalIds = layer.nestedModalIds ?? EMPTY_ADDRESSES;
      const currentFocus = resolveActiveFocusAddress();

      let record = knownModals.get(layer.id);
      const isNewlyOpened = record === undefined;
      if (record === undefined) {
        const opener =
          currentFocus !== null && !registeredSet.has(currentFocus) ? currentFocus : null;
        record = {
          openSeq: nextLayerSeq,
          openerAddress: opener,
          lastAddresses: effectiveAddresses,
        };
        nextLayerSeq += 1;
        knownModals.set(layer.id, record);
      } else {
        record.lastAddresses = effectiveAddresses;
      }

      modalLayers.push({
        id: layer.id,
        openSeq: record.openSeq,
        addresses: effectiveAddresses,
        nestedModalIds,
      });

      const top = resolveTopModal();
      if (isNewlyOpened && top?.id === layer.id && effectiveAddresses[0] !== undefined) {
        if (currentFocus === null || !registeredSet.has(currentFocus)) {
          requestFocus(effectiveAddresses[0]);
        }
      }
    },
    releaseModalLayer: (layerId: string, restoreFocus = true) => {
      const record = knownModals.get(layerId);
      if (record === undefined) {
        return;
      }
      knownModals.delete(layerId);
      const currentFocus = resolveActiveFocusAddress();
      const focusWasInside = currentFocus !== null && record.lastAddresses.includes(currentFocus);
      if (!restoreFocus) {
        if (focusWasInside) {
          pendingBlurAddress = activeFocusAddress;
          activeFocusAddress = null;
        }
        return;
      }
      if (record.openerAddress !== null && (currentFocus === null || focusWasInside)) {
        requestFocus(record.openerAddress);
      } else if (currentFocus !== null) {
        pendingFocusSync = true;
      }
    },
    hasActiveModalLayer: () => resolveTopModal() !== undefined,
    activeTabStopAddresses: () => resolveEffectiveTabStops().map((s) => s.address),
    registerEscapeLayer: (layer: KitEscapeLayerRegistration) => {
      let seq = knownEscapeSeqs.get(layer.id);
      if (seq === undefined) {
        seq = nextLayerSeq;
        nextLayerSeq += 1;
        knownEscapeSeqs.set(layer.id, seq);
      }
      escapeLayers.push({
        id: layer.id,
        openSeq: seq,
        passOrder: escapeLayers.length,
        blocksUnderlying: layer.blocksUnderlying === true,
        nestedIds: layer.nestedIds ?? EMPTY_ADDRESSES,
        onEscape: layer.onEscape,
      });
    },
    releaseEscapeLayer: (layerId: string) => {
      knownEscapeSeqs.delete(layerId);
    },
    registerPartEscapeHandler: (partAddress: string, onEscape: () => boolean) => {
      if (partAddress.length > 0) {
        partEscapeHandlers.set(partAddress, onEscape);
      }
    },
    handleEscape: (): boolean => {
      if (escapeLayers.length > 0) {
        const ordered = [...escapeLayers].sort((a, b) => {
          if (a.nestedIds.includes(b.id)) return 1;
          if (b.nestedIds.includes(a.id)) return -1;
          if (b.openSeq !== a.openSeq) return b.openSeq - a.openSeq;
          return b.passOrder - a.passOrder;
        });
        for (const layer of ordered) {
          if (layer.onEscape()) {
            return true;
          }
          if (layer.blocksUnderlying) {
            return true;
          }
        }
      }
      return handlePartEscape();
    },
    handlePartEscape,
    dropGoneFocus: () => {
      settleDrawing();
      const address = activeFocusAddress;
      if (address === null || address !== heldAddress || drawing !== null) return null;
      if (Date.now() - sureAtMs > GONE_KEYS_MS) return null;
      if (tabStopIndices.has(address) || tiedAddresses.has(address)) return null;
      const by = address === pressedAddress ? 'press' : 'keyboard';
      clearFocus();
      pendingFocusSync = false;
      heldAddress = null;
      return by;
    },
    requestFocusSync: () => {
      settleDrawing();
      pendingFocusSync = true;
    },
    isFocusSyncPending: () => {
      settleDrawing();
      return pendingFocusSync && pressedAddress !== null && pressedAddress === activeFocusAddress;
    },
    settleFocusSync: (partAddress: string): void => {
      const handle = deps.getFocusHandle(partAddress);
      if (handle === undefined) return;
      noteDrawing();
      drawnAddresses.add(partAddress);
      if (partAddress === activeFocusAddress && handle.is_focused()) shownAddress = partAddress;
    },
    consumePendingFocusSync: (cx: Context | AsyncContext): boolean => {
      settleDrawing();
      if (!pendingFocusSync) {
        return false;
      }
      pendingFocusSync = false;
      applyActiveFocus(cx);
      return true;
    },
    reassertActiveFocus: (cx: Context | AsyncContext): void => {
      settleDrawing();
      if (activeFocusAddress === null || owedAddress !== activeFocusAddress) {
        return;
      }
      applyActiveFocus(cx);
    },
    focusBoundary: (edge: 'first' | 'last', cx: Context | AsyncContext): boolean => {
      const stops = resolveEffectiveTabStops();
      const target = edge === 'first' ? stops[0] : stops[stops.length - 1];
      if (target === undefined) {
        return false;
      }
      activateTabStop(target, cx);
      return true;
    },
    moveFocus: (direction: 'next' | 'prev', cx: Context | AsyncContext): KitTabMoveResult => {
      const topModal = resolveTopModal();
      if (topModal !== undefined) {
        const modalStops = resolveEffectiveTabStops();
        if (modalStops.length === 0) {
          return 'moved';
        }
        const currentModalFocus = resolveActiveFocusAddress();
        let modalIdx =
          currentModalFocus !== null
            ? modalStops.findIndex((s) => s.address === currentModalFocus)
            : -1;
        if (modalIdx === -1 && currentModalFocus !== null) {
          const colonIdx = currentModalFocus.indexOf(':');
          if (colonIdx > 0) {
            const instancePrefix = currentModalFocus.slice(0, colonIdx + 1);
            modalIdx = modalStops.findIndex((s) => s.address.startsWith(instancePrefix));
          }
        }
        const nextModalIdx =
          modalIdx === -1
            ? direction === 'next'
              ? 0
              : modalStops.length - 1
            : (modalIdx + (direction === 'next' ? 1 : -1) + modalStops.length) % modalStops.length;
        const modalTarget = modalStops[nextModalIdx];
        if (modalTarget !== undefined) {
          activateTabStop(modalTarget, cx);
        }
        return 'moved';
      }

      const current = resolveActiveFocusAddress();
      if (current === null) {
        return 'none';
      }
      if (tabStops.length === 0) {
        clearFocus();
        return direction === 'next' ? 'leave-end' : 'leave-start';
      }
      let idx = tabStopIndices.get(current);
      if (idx === undefined) {
        const colonIdx = current.indexOf(':');
        if (colonIdx > 0) {
          const instancePrefix = current.slice(0, colonIdx + 1);
          for (let i = 0; i < tabStops.length; i += 1) {
            if (tabStops[i]?.address.startsWith(instancePrefix)) {
              idx = i;
              break;
            }
          }
        }
      }
      if (idx === undefined) {
        const fallback = direction === 'next' ? tabStops[0] : tabStops[tabStops.length - 1];
        if (fallback === undefined) {
          clearFocus();
          return direction === 'next' ? 'leave-end' : 'leave-start';
        }
        activateTabStop(fallback, cx);
        return 'moved';
      }
      const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
      if (nextIdx < 0) {
        clearFocus();
        return 'leave-start';
      }
      if (nextIdx >= tabStops.length) {
        clearFocus();
        return 'leave-end';
      }
      const target = tabStops[nextIdx];
      if (target === undefined) {
        clearFocus();
        return direction === 'next' ? 'leave-end' : 'leave-start';
      }
      activateTabStop(target, cx);
      return 'moved';
    },
    reset: () => {
      tabStops.length = 0;
      tabStopIndices.clear();
      tiedAddresses.clear();
      modalLayers.length = 0;
      knownModals.clear();
      escapeLayers.length = 0;
      knownEscapeSeqs.clear();
      partEscapeHandlers.clear();
      pendingFocusSync = false;
      pendingBlurAddress = null;
      activeFocusAddress = null;
    },
  };
}

// Every part of every render comes through here. At the top level: a local function that calls
// itself is freed only in a clean-up of the engine, which can stop a render.
function collectRecorded<T>(
  item: unknown,
  recorded: WeakMap<object, readonly T[]>,
  belowRecorded: boolean,
  found: Set<T>,
): Set<T> {
  if (item === null || typeof item !== 'object') return found;
  if (Array.isArray(item)) {
    for (const entry of item) collectRecorded(entry, recorded, belowRecorded, found);
    return found;
  }
  const own = recorded.get(item);
  for (const value of own ?? []) found.add(value);
  if (own !== undefined && !belowRecorded) return found;
  const { childNodes } = item as { readonly childNodes?: unknown };
  return Array.isArray(childNodes)
    ? collectRecorded(childNodes, recorded, belowRecorded, found)
    : found;
}
