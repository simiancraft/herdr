/**
 * Render-pass tab-stop registry and modal-layer keyboard focus containment
 * (`createTabOrderCoordinator`) for `simian-herdr-ui`.
 *
 * Tracks ordered focusable part addresses across each GPUI render pass,
 * prunes unmounted eager zones via `WeakMap` element metadata, and restricts
 * `Tab` / `Shift+Tab` traversal (with wraparound, initial focus entry, and
 * opener focus return) to the topmost open modal layer when active.
 */

import type { AsyncContext, Context, FocusHandle } from 'gpui-kit';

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

export interface TabOrderDependencies {
  readonly ensureFocusHandle: (partAddress: string, cx: Context | AsyncContext) => FocusHandle;
  readonly getFocusHandle: (partAddress: string) => FocusHandle | undefined;
  readonly hasNativeEditor: (partAddress: string) => boolean;
  readonly blurNativeEditors: (partAddress: string) => void;
}

export interface TabOrderCoordinator {
  readonly focusPart: (partAddress: string, cx?: Context | AsyncContext) => void;
  readonly focusEditorPart: (partAddress: string) => void;
  readonly blurPart: (partAddress: string) => void;
  readonly clearFocus: () => void;
  readonly isPartFocused: (partAddress: string) => boolean;
  readonly focusedPartAddress: () => string | null;
  readonly hasFocusedPart: () => boolean;
  readonly beginTabOrderPass: () => void;
  readonly registerTabStop: (stop: KitTabStopRegistration) => void;
  readonly unregisterTabStops: (addresses: readonly string[]) => void;
  readonly registerModalLayer: (layer: KitModalLayerRegistration) => void;
  readonly releaseModalLayer: (layerId: string, restoreFocus?: boolean) => void;
  readonly hasActiveModalLayer: () => boolean;
  readonly activeTabStopAddresses: () => readonly string[];
  readonly consumePendingFocusSync: (cx: Context | AsyncContext) => boolean;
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

const EMPTY_ADDRESSES: readonly string[] = [];
const ELEMENT_TAB_STOPS = new WeakMap<object, readonly string[]>();
const ELEMENT_MODAL_IDS = new WeakMap<object, readonly string[]>();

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
 * Collects ordered tab-stop part addresses recorded beneath `zone`.
 */
export function collectZoneTabStops(zone: unknown): readonly string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (item: unknown): void => {
    if (item === null || item === undefined || typeof item !== 'object') {
      return;
    }
    if (Array.isArray(item)) {
      for (const entry of item) {
        visit(entry);
      }
      return;
    }
    const recorded = ELEMENT_TAB_STOPS.get(item);
    if (recorded !== undefined) {
      for (const addr of recorded) {
        if (!seen.has(addr)) {
          seen.add(addr);
          out.push(addr);
        }
      }
      return;
    }
    const childNodes = (item as { readonly childNodes?: unknown }).childNodes;
    if (Array.isArray(childNodes)) {
      for (const child of childNodes) {
        visit(child);
      }
    }
  };
  visit(zone);
  return out;
}

/**
 * Collects open modal layer IDs recorded beneath `zone`.
 */
export function collectZoneModalIds(zone: unknown): readonly string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (item: unknown): void => {
    if (item === null || item === undefined || typeof item !== 'object') {
      return;
    }
    if (Array.isArray(item)) {
      for (const entry of item) {
        visit(entry);
      }
      return;
    }
    const recorded = ELEMENT_MODAL_IDS.get(item);
    if (recorded !== undefined) {
      for (const id of recorded) {
        if (!seen.has(id)) {
          seen.add(id);
          out.push(id);
        }
      }
    }
    const childNodes = (item as { readonly childNodes?: unknown }).childNodes;
    if (Array.isArray(childNodes)) {
      for (const child of childNodes) {
        visit(child);
      }
    }
  };
  visit(zone);
  return out;
}

/**
 * Creates a retained tab-order and modal-layer focus coordinator for a `KitHost`.
 */
export function createTabOrderCoordinator(deps: TabOrderDependencies): TabOrderCoordinator {
  const tabStops: KitTabStopRegistration[] = [];
  const tabStopIndices = new Map<string, number>();
  const modalLayers: ActiveModalLayer[] = [];
  const knownModals = new Map<string, KnownModalRecord>();
  let nextModalSeq = 1;
  let pendingFocusSync = false;
  let activeFocusAddress: string | null = null;

  const resolveActiveFocusAddress = (): string | null => {
    if (activeFocusAddress === null) {
      return null;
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

  const activateTabStop = (stop: KitTabStopRegistration, cx: Context | AsyncContext): void => {
    const prev = resolveActiveFocusAddress();
    activeFocusAddress = stop.address;
    if (prev !== null && prev !== stop.address) {
      deps.blurNativeEditors(prev);
      notifyTabStopBlur(prev);
    }
    if (stop.isTextEditor === true && stop.onFocus !== undefined) {
      stop.onFocus(cx);
    } else {
      const handle = deps.ensureFocusHandle(stop.address, cx);
      handle.focus();
      stop.onFocus?.(cx);
    }
  };

  const assignModalFocus = (nextAddress: string): void => {
    if (activeFocusAddress !== null && activeFocusAddress !== nextAddress) {
      deps.blurNativeEditors(activeFocusAddress);
    }
    activeFocusAddress = nextAddress;
    deps.getFocusHandle(nextAddress)?.focus();
    pendingFocusSync = true;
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

  return {
    focusPart: (partAddress: string, cx?: Context | AsyncContext) => {
      if (activeFocusAddress !== null && activeFocusAddress !== partAddress) {
        deps.blurNativeEditors(activeFocusAddress);
      }
      activeFocusAddress = partAddress;
      if (cx !== undefined) {
        const handle = deps.ensureFocusHandle(partAddress, cx);
        handle.focus();
      } else {
        deps.getFocusHandle(partAddress)?.focus();
      }
    },
    focusEditorPart: (partAddress: string) => {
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
      tabStops.length = 0;
      tabStopIndices.clear();
      modalLayers.length = 0;
    },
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
          openSeq: nextModalSeq,
          openerAddress: opener,
          lastAddresses: effectiveAddresses,
        };
        nextModalSeq += 1;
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
          assignModalFocus(effectiveAddresses[0]);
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
          clearFocus();
        }
        return;
      }
      if (record.openerAddress !== null && (currentFocus === null || focusWasInside)) {
        assignModalFocus(record.openerAddress);
      } else if (currentFocus !== null) {
        pendingFocusSync = true;
      }
    },
    hasActiveModalLayer: () => resolveTopModal() !== undefined,
    activeTabStopAddresses: () => resolveEffectiveTabStops().map((s) => s.address),
    consumePendingFocusSync: (cx: Context | AsyncContext): boolean => {
      if (!pendingFocusSync) {
        return false;
      }
      pendingFocusSync = false;
      if (activeFocusAddress === null) {
        return true;
      }
      const idx = tabStopIndices.get(activeFocusAddress);
      const stop = idx !== undefined ? tabStops[idx] : undefined;
      if (stop !== undefined) {
        activateTabStop(stop, cx);
      } else {
        const handle = deps.ensureFocusHandle(activeFocusAddress, cx);
        handle.focus();
      }
      return true;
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
      modalLayers.length = 0;
      knownModals.clear();
      pendingFocusSync = false;
      activeFocusAddress = null;
    },
  };
}
