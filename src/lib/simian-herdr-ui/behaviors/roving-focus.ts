/**
 * Roving focus and composite directional keyboard navigation behavior.
 *
 * Supports:
 * - Single roving Tab stop (`tabStopMode: 'roving'`, default for tabs, radio
 *   groups, toolbars, listboxes, menus, and trees) where one item holds `0`
 *   and peers hold `-1`.
 * - Multi-stop directional navigation (`tabStopMode: 'all'`, used by accordion
 *   header triggers) where enabled items remain in the Tab sequence while
 *   ArrowUp, ArrowDown, Home, and End move focus across headers.
 * - Horizontal, vertical, and two-axis arrow navigation, optional looping,
 *   skipping disabled or hidden items, preferred initial stop selection, and
 *   automatic focus recovery when the active stop is disabled or removed.
 *
 * Pure TypeScript with zero host imports.
 */

import type { KitKeyEvent, PrimitiveContext } from '../define-primitive.ts';
import type { HandledKey } from '../roles.ts';

type RovingOrientation = 'horizontal' | 'vertical' | 'both';
type RovingTabStopMode = 'roving' | 'all';

export interface RovingCandidate<Props extends object = Record<string, unknown>> {
  readonly key: string;
  readonly props: Props;
  readonly disabled: boolean;
  readonly focusable: boolean;
  readonly preferred: boolean;
}

interface RovingMoveContext<Props extends object = Record<string, unknown>> {
  readonly fromKey: string;
  readonly fromIndex: number;
  readonly items: readonly RovingCandidate<Props>[];
}

export interface RovingFocusOptions<
  State extends object,
  Props extends object = Record<string, unknown>,
> {
  readonly slot: string;
  readonly stateKey: keyof State & string;
  readonly orientation?: (() => RovingOrientation) | undefined;
  readonly loop?: (() => boolean) | undefined;
  readonly tabStopMode?: RovingTabStopMode | undefined;
  readonly remember?: boolean | undefined;
  readonly disabled?:
    | ((item: { readonly key: string; readonly props: Props }) => boolean)
    | undefined;
  readonly focusable?:
    | ((item: { readonly key: string; readonly props: Props }) => boolean)
    | undefined;
  readonly preferred?:
    | ((item: { readonly key: string; readonly props: Props }) => boolean)
    | undefined;
  readonly move?:
    | ((event: KitKeyEvent, context: RovingMoveContext<Props>) => string | undefined)
    | undefined;
  readonly onFocusMove?:
    | ((nextKey: string, fromKey: string, event?: KitKeyEvent) => void)
    | undefined;
}

interface RovingMoveResult {
  readonly key: string;
  readonly from: string;
  readonly shift: boolean;
}

export interface RovingFocusBehavior<
  State extends object,
  Props extends object = Record<string, unknown>,
> {
  readonly activeStop: (state?: State) => string | null;
  readonly tabIndexFor: (state: State, itemKey: string, ownDisabled?: boolean) => 0 | -1;
  readonly isFocused: (state: State, itemKey: string) => boolean;
  readonly handledKeys: () => readonly HandledKey[];
  readonly items: () => readonly RovingCandidate<Props>[];
  readonly focus: (itemKey?: string) => string | null;
  readonly handleItemFocus: (itemKey: string) => void;
  readonly handleKeyDown: (fromKey: string, event: KitKeyEvent) => RovingMoveResult | undefined;
  readonly reconcile: () => string | null;
  readonly onFocusRequest: (listener: (targetKey: string) => void) => () => void;
}

const HORIZONTAL_KEYS: readonly HandledKey[] = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
const VERTICAL_KEYS: readonly HandledKey[] = ['ArrowUp', 'ArrowDown', 'Home', 'End'];
const BOTH_AXIS_KEYS: readonly HandledKey[] = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
];

/**
 * Computes the next index for a directional step (`1`, `-1`, `'first'`, `'last'`)
 * across `count` focusable items.
 */
export function stepRovingIndex(
  fromIndex: number,
  step: 1 | -1 | 'first' | 'last',
  count: number,
  loop: boolean,
): number {
  if (count <= 0) return -1;
  if (step === 'first') return 0;
  if (step === 'last') return count - 1;
  const candidate = fromIndex + step;
  if (candidate >= 0 && candidate < count) return candidate;
  if (!loop) {
    return Math.max(0, Math.min(count - 1, fromIndex));
  }
  return ((candidate % count) + count) % count;
}

/**
 * Selects the winning tab-stop item key from an ordered list of candidates,
 * honoring a remembered key first, then a preferred enabled item, then the
 * first enabled focusable item, and finally any focusable item.
 */
export function resolveRovingStopKey<Props extends object>(
  candidates: readonly RovingCandidate<Props>[],
  rememberedKey: string | null,
): string | null {
  const focusables = candidates.filter((c) => c.focusable);
  if (focusables.length === 0) return null;

  if (rememberedKey !== null) {
    const remembered = focusables.find((c) => c.key === rememberedKey && !c.disabled);
    if (remembered !== undefined) return remembered.key;
  }

  const preferredEnabled = focusables.find((c) => c.preferred && !c.disabled);
  if (preferredEnabled !== undefined) return preferredEnabled.key;

  const firstEnabled = focusables.find((c) => !c.disabled);
  if (firstEnabled !== undefined) return firstEnabled.key;

  return focusables[0]?.key ?? null;
}

/**
 * Creates a roving focus controller over a primitive slot's registered parts.
 */
export function createRovingFocus<
  Options extends object,
  State extends object,
  Props extends object = Record<string, unknown>,
>(
  context: Pick<PrimitiveContext<Options, State, string>, 'store' | 'partsOf' | 'onDestroy'>,
  options: RovingFocusOptions<State, Props>,
): RovingFocusBehavior<State, Props> {
  const remember = options.remember ?? true;
  const tabStopMode: RovingTabStopMode = options.tabStopMode ?? 'roving';
  let rememberedKey: string | null = null;
  const focusListeners = new Set<(targetKey: string) => void>();

  context.onDestroy(() => {
    focusListeners.clear();
  });

  const orientation = (): RovingOrientation => options.orientation?.() ?? 'vertical';
  const shouldLoop = (): boolean => options.loop?.() ?? true;

  const readCandidates = (): RovingCandidate<Props>[] =>
    context.partsOf(options.slot).map((rec) => {
      const typedProps = rec.props as Props;
      const entry = { key: rec.key, props: typedProps };
      const isDisabled = options.disabled ? options.disabled(entry) : false;
      const isFocusable = options.focusable ? options.focusable(entry) : !isDisabled;
      const isPreferred = options.preferred ? options.preferred(entry) : false;
      return {
        key: rec.key,
        props: typedProps,
        disabled: isDisabled,
        focusable: isFocusable,
        preferred: isPreferred,
      };
    });

  const setStopInStore = (nextKey: string | null): void => {
    context.store.set({ [options.stateKey]: nextKey } as unknown as Partial<State>);
  };

  const emitFocusRequest = (targetKey: string): void => {
    for (const listener of focusListeners) {
      listener(targetKey);
    }
  };

  const resolveActiveStop = (snapshot: State = context.store.get()): string | null => {
    const stored = (snapshot[options.stateKey] as string | null | undefined) ?? null;
    const candidates = readCandidates();
    if (candidates.length === 0) return stored;
    const desired = resolveRovingStopKey(candidates, remember ? (stored ?? rememberedKey) : null);
    return desired;
  };

  const reconcile = (): string | null => {
    const next = resolveActiveStop();
    const current = (context.store.get()[options.stateKey] as string | null | undefined) ?? null;
    if (next !== current) {
      if (remember) rememberedKey = next;
      setStopInStore(next);
    }
    return next;
  };

  const focus = (requestedKey?: string): string | null => {
    const candidates = readCandidates().filter((c) => c.focusable && !c.disabled);
    let target: string | null = null;
    if (requestedKey !== undefined) {
      const exact = candidates.find((c) => c.key === requestedKey);
      target = exact ? exact.key : null;
    } else {
      target = resolveActiveStop();
    }
    if (target !== null) {
      if (remember) rememberedKey = target;
      setStopInStore(target);
      emitFocusRequest(target);
    }
    return target;
  };

  const handleItemFocus = (itemKey: string): void => {
    if (remember) {
      rememberedKey = itemKey;
    }
    setStopInStore(itemKey);
  };

  const handleKeyDown = (fromKey: string, event: KitKeyEvent): RovingMoveResult | undefined => {
    if (event.modifiers.alt || event.modifiers.control || event.modifiers.platform) {
      return undefined;
    }

    const focusables = readCandidates().filter((c) => c.focusable && !c.disabled);
    if (focusables.length === 0) return undefined;
    const fromIndex = focusables.findIndex((c) => c.key === fromKey);
    const resolvedFromIndex = Math.max(fromIndex, 0);
    const originKey = focusables[resolvedFromIndex]?.key ?? fromKey;

    let targetKey: string | undefined;
    if (options.move !== undefined) {
      targetKey = options.move(event, {
        fromKey: originKey,
        fromIndex: resolvedFromIndex,
        items: focusables,
      });
    } else {
      const step = keyToStep(event.key, orientation());
      if (step === undefined) return undefined;
      const nextIndex = stepRovingIndex(resolvedFromIndex, step, focusables.length, shouldLoop());
      targetKey = focusables[nextIndex]?.key;
    }

    if (targetKey === undefined) return undefined;
    event.stopPropagation();

    if (remember) {
      rememberedKey = targetKey;
    }
    setStopInStore(targetKey);
    if (targetKey !== originKey) {
      emitFocusRequest(targetKey);
      options.onFocusMove?.(targetKey, originKey, event);
    }

    return {
      key: targetKey,
      from: originKey,
      shift: event.modifiers.shift,
    };
  };

  return {
    activeStop: resolveActiveStop,
    tabIndexFor: (snapshot: State, itemKey: string, ownDisabled = false): 0 | -1 => {
      if (ownDisabled) return -1;
      if (tabStopMode === 'all') return 0;
      const winner = resolveActiveStop(snapshot);
      if (winner === null) return 0;
      return winner === itemKey ? 0 : -1;
    },
    isFocused: (snapshot: State, itemKey: string): boolean => {
      const stored = (snapshot[options.stateKey] as string | null | undefined) ?? null;
      return stored !== null && stored === itemKey;
    },
    handledKeys: (): readonly HandledKey[] => {
      const dir = orientation();
      if (dir === 'horizontal') return HORIZONTAL_KEYS;
      if (dir === 'vertical') return VERTICAL_KEYS;
      return BOTH_AXIS_KEYS;
    },
    items: readCandidates,
    focus,
    handleItemFocus,
    handleKeyDown,
    reconcile,
    onFocusRequest: (listener) => {
      focusListeners.add(listener);
      return () => {
        focusListeners.delete(listener);
      };
    },
  };
}

function keyToStep(rawKey: string, dir: RovingOrientation): 1 | -1 | 'first' | 'last' | undefined {
  const normalized = rawKey.toLowerCase();
  if (normalized === 'home') return 'first';
  if (normalized === 'end') return 'last';
  if (normalized === 'arrowdown' || normalized === 'down') {
    return dir !== 'horizontal' ? 1 : undefined;
  }
  if (normalized === 'arrowup' || normalized === 'up') {
    return dir !== 'horizontal' ? -1 : undefined;
  }
  if (normalized === 'arrowright' || normalized === 'right') {
    return dir !== 'vertical' ? 1 : undefined;
  }
  if (normalized === 'arrowleft' || normalized === 'left') {
    return dir !== 'vertical' ? -1 : undefined;
  }
  return undefined;
}
