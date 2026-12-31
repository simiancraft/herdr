/**
 * Single-panel disclosure (`collapsible`) and multi-item accordion disclosure
 * behaviors: single vs multiple open panels, non-collapsible locked active item,
 * per-item disabled and cancelable `onOpenChange` callbacks, `openAll` / `closeAll`,
 * and Enter/Space keyboard toggling.
 *
 * Pure TypeScript with zero host imports.
 */

import type { KitKeyEvent, PrimitiveContext } from '../define-primitive.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  createChange,
  createChangeDetails,
} from '../store.ts';

export type DisclosureChangeReason = 'trigger-press' | 'imperative';

export interface SingleDisclosureOptions {
  readonly open?: boolean | undefined;
  readonly defaultOpen?: boolean | undefined;
  readonly onOpenChange?:
    | ((open: boolean, details: ChangeDetails<DisclosureChangeReason>) => void)
    | undefined;
  readonly disabled?: boolean | undefined;
}

export interface SingleDisclosureStateSlice {
  readonly open: boolean;
  readonly disabled: boolean;
}

export interface SingleDisclosureBehavior {
  readonly isOpen: () => boolean;
  readonly setOpen: (
    open: boolean,
    details?: ChangeDispatchOptions<DisclosureChangeReason>,
  ) => boolean;
  readonly open: (details?: ChangeDispatchOptions<DisclosureChangeReason>) => boolean;
  readonly close: (details?: ChangeDispatchOptions<DisclosureChangeReason>) => boolean;
  readonly toggle: (details?: ChangeDispatchOptions<DisclosureChangeReason>) => boolean;
  readonly handleKeyDown: (event: KitKeyEvent) => boolean;
}

export interface AccordionItemConfig {
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly onOpenChange?:
    | ((open: boolean, details: ChangeDetails<DisclosureChangeReason>) => void)
    | undefined;
}

export interface AccordionDisclosureOptions {
  readonly value?: readonly string[] | undefined;
  readonly defaultValue?: readonly string[] | undefined;
  readonly onValueChange?:
    | ((value: string[], details: ChangeDetails<DisclosureChangeReason>) => void)
    | undefined;
  readonly multiple?: boolean | undefined;
  readonly collapsible?: boolean | undefined;
  readonly disabled?: boolean | undefined;
}

export interface AccordionDisclosureStateSlice {
  readonly value: readonly string[];
  readonly multiple: boolean;
  readonly collapsible: boolean;
  readonly disabled: boolean;
}

export interface AccordionDisclosureBehavior {
  readonly getValue: () => readonly string[];
  readonly isOpen: (itemKey: string) => boolean;
  readonly isLockedOpen: (itemKey: string) => boolean;
  readonly isItemDisabled: (itemKey: string, ownDisabled?: boolean) => boolean;
  readonly setValue: (
    next: readonly string[],
    details?: ChangeDispatchOptions<DisclosureChangeReason>,
  ) => boolean;
  readonly open: (
    itemKey: string,
    details?: ChangeDispatchOptions<DisclosureChangeReason>,
  ) => boolean;
  readonly close: (
    itemKey: string,
    details?: ChangeDispatchOptions<DisclosureChangeReason>,
  ) => boolean;
  readonly toggle: (
    itemKey: string,
    details?: ChangeDispatchOptions<DisclosureChangeReason>,
  ) => boolean;
  readonly openAll: (
    itemKeys: readonly string[],
    details?: ChangeDispatchOptions<DisclosureChangeReason>,
  ) => boolean;
  readonly closeAll: (details?: ChangeDispatchOptions<DisclosureChangeReason>) => boolean;
  readonly handleTriggerKeyDown: (itemKey: string, event: KitKeyEvent) => boolean;
}

const TRIGGER_KEYS: ReadonlySet<string> = new Set(['Enter', 'enter', 'Space', 'space', ' ']);

/**
 * Initializes state for a single disclosure primitive.
 */
export function initialDisclosureState(
  options: SingleDisclosureOptions,
): SingleDisclosureStateSlice {
  return {
    open: options.open ?? options.defaultOpen ?? false,
    disabled: options.disabled === true,
  };
}

/**
 * Synchronizes controlled options for a single disclosure primitive.
 */
export function syncDisclosureState(
  options: SingleDisclosureOptions,
): Partial<SingleDisclosureStateSlice> {
  return {
    disabled: options.disabled === true,
    ...(options.open !== undefined ? { open: options.open } : {}),
  };
}

/**
 * Creates a single-panel disclosure behavior.
 */
export function createDisclosure<
  Options extends SingleDisclosureOptions,
  State extends SingleDisclosureStateSlice,
>(
  context: Pick<PrimitiveContext<Options, State>, 'store' | 'options' | 'isControlled'> &
    Partial<Pick<PrimitiveContext<Options, State>, 'onOptions'>>,
): SingleDisclosureBehavior {
  const change = createChange(context);

  const setOpen = (
    nextOpen: boolean,
    details?: ChangeDispatchOptions<DisclosureChangeReason>,
  ): boolean => {
    if (context.store.get().disabled) return false;
    return change('open', nextOpen as State['open'], {
      reason: details?.reason ?? 'imperative',
      source: details?.source,
    });
  };

  const toggle = (details?: ChangeDispatchOptions<DisclosureChangeReason>): boolean => {
    const currentOpen = change.latest('open') as boolean;
    return setOpen(!currentOpen, {
      reason: details?.reason ?? 'trigger-press',
      source: details?.source,
    });
  };

  return {
    isOpen: () => context.store.get().open,
    setOpen,
    open: (details) => setOpen(true, details),
    close: (details) => setOpen(false, details),
    toggle,
    handleKeyDown: (event: KitKeyEvent): boolean => {
      if (!TRIGGER_KEYS.has(event.key)) return false;
      event.stopPropagation();
      if (event.isHeld) return false;
      return toggle({ reason: 'trigger-press', source: 'keyboard' });
    },
  };
}

/**
 * Initializes state for a multi-item accordion disclosure primitive.
 */
export function initialAccordionDisclosureState(
  options: AccordionDisclosureOptions,
): AccordionDisclosureStateSlice {
  const multiple = options.multiple === true;
  const raw = options.value ?? options.defaultValue ?? [];
  const normalized = normalizeOpenList(raw, multiple);
  return {
    value: normalized,
    multiple,
    collapsible: options.collapsible ?? true,
    disabled: options.disabled === true,
  };
}

/**
 * Synchronizes controlled options for an accordion disclosure primitive.
 */
export function syncAccordionDisclosureState(
  options: AccordionDisclosureOptions,
): Partial<AccordionDisclosureStateSlice> {
  const multiple = options.multiple === true;
  return {
    multiple,
    collapsible: options.collapsible ?? true,
    disabled: options.disabled === true,
    ...(options.value !== undefined ? { value: normalizeOpenList(options.value, multiple) } : {}),
  };
}

/**
 * Creates a multi-item accordion disclosure behavior supporting single/multiple
 * modes, non-collapsible locked panels, per-item disabled flags, and per-item
 * cancelable `onOpenChange` callbacks.
 */
export function createAccordionDisclosure<
  Options extends AccordionDisclosureOptions,
  State extends AccordionDisclosureStateSlice,
>(
  context: Pick<
    PrimitiveContext<Options, State, string>,
    'store' | 'options' | 'isControlled' | 'partProps' | 'partsOf'
  >,
  itemSlotName = 'item',
): AccordionDisclosureBehavior {
  const change = createChange(context);

  const readItemConfig = (itemKey: string): AccordionItemConfig | undefined =>
    context.partProps<AccordionItemConfig>(itemSlotName, itemKey);

  const isItemDisabled = (itemKey: string, ownDisabled?: boolean): boolean => {
    if (ownDisabled === true || context.store.get().disabled) return true;
    return readItemConfig(itemKey)?.disabled === true;
  };

  const isLockedOpen = (itemKey: string): boolean => {
    const snap = context.store.get();
    const active = change.latest('value') as readonly string[];
    return !(snap.multiple || snap.collapsible) && active.includes(itemKey);
  };

  const commitValue = (
    requested: readonly string[],
    details?: ChangeDispatchOptions<DisclosureChangeReason>,
  ): boolean => {
    const snap = context.store.get();
    if (snap.disabled) return false;
    const currentList = change.latest('value') as readonly string[];
    const normalized = normalizeOpenList(requested, snap.multiple);

    const reason: DisclosureChangeReason = details?.reason ?? 'imperative';
    const allTouchedKeys = new Set<string>([...currentList, ...normalized]);
    for (const candidateKey of allTouchedKeys) {
      const wasOpen = currentList.includes(candidateKey);
      const willOpen = normalized.includes(candidateKey);
      if (wasOpen === willOpen) continue;
      const itemCb = readItemConfig(candidateKey)?.onOpenChange;
      if (itemCb !== undefined) {
        const itemDetails = createChangeDetails(reason, details?.source);
        itemCb(willOpen, itemDetails);
        if (itemDetails.canceled) {
          return false;
        }
      }
    }

    return change('value', normalized as unknown as State['value'], {
      reason,
      source: details?.source,
    });
  };

  const setItemOpen = (
    itemKey: string,
    targetOpen: boolean,
    details?: ChangeDispatchOptions<DisclosureChangeReason>,
  ): boolean => {
    if (isItemDisabled(itemKey)) return false;
    const currentList = change.latest('value') as readonly string[];
    const currentlyOpen = currentList.includes(itemKey);
    if (currentlyOpen === targetOpen) return false;
    if (!targetOpen && isLockedOpen(itemKey)) return false;

    const multiple = context.store.get().multiple;
    const nextList = targetOpen
      ? multiple
        ? [...currentList, itemKey]
        : [itemKey]
      : currentList.filter((entry) => entry !== itemKey);

    return commitValue(nextList, details);
  };

  return {
    getValue: () => context.store.get().value,
    isOpen: (itemKey: string) => context.store.get().value.includes(itemKey),
    isLockedOpen,
    isItemDisabled,
    setValue: commitValue,
    open: (itemKey, details) => setItemOpen(itemKey, true, details),
    close: (itemKey, details) => setItemOpen(itemKey, false, details),
    toggle: (itemKey, details) => {
      const currentList = change.latest('value') as readonly string[];
      const nextOpen = !currentList.includes(itemKey);
      return setItemOpen(itemKey, nextOpen, {
        reason: details?.reason ?? 'trigger-press',
        source: details?.source,
      });
    },
    openAll: (itemKeys, details) => {
      const snap = context.store.get();
      if (!snap.multiple || snap.disabled) return false;
      const candidates =
        itemKeys.length > 0 ? itemKeys : context.partsOf(itemSlotName).map((record) => record.key);
      const enabled = candidates.filter((k) => k.length > 0 && !isItemDisabled(k));
      const currentList = change.latest('value') as readonly string[];
      return commitValue([...currentList, ...enabled], details);
    },
    closeAll: (details) => {
      const snap = context.store.get();
      if (snap.disabled) return false;
      const currentList = change.latest('value') as readonly string[];
      const retained = currentList.filter((k) => isLockedOpen(k) || isItemDisabled(k));
      return commitValue(retained, details);
    },
    handleTriggerKeyDown: (itemKey: string, event: KitKeyEvent): boolean => {
      if (!TRIGGER_KEYS.has(event.key)) return false;
      event.stopPropagation();
      if (event.isHeld) return false;
      const currentList = change.latest('value') as readonly string[];
      return setItemOpen(itemKey, !currentList.includes(itemKey), {
        reason: 'trigger-press',
        source: 'keyboard',
      });
    },
  };
}

function normalizeOpenList(values: readonly string[], multiple: boolean): string[] {
  const unique: string[] = [];
  for (const item of values) {
    if (item.length > 0 && !unique.includes(item)) {
      unique.push(item);
    }
  }
  return multiple ? unique : unique.slice(0, 1);
}
