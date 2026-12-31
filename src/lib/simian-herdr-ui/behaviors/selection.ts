/**
 * Pure single and multiple selection behavior (`createSelection`).
 *
 * Keeps the active keyboard highlight (`highlightedKey`) distinct from the
 * committed choice (`selectedKeys`) for `listbox`, `select`, `combobox`,
 * `command`, `tree`, and `table`. Zero host imports.
 */

import type { PrimitiveContext } from '../define-primitive.ts';
import { type ChangeDetails, type ChangeDispatchOptions, createChange } from '../store.ts';

export type SelectionMode = 'single' | 'multiple';
export type SelectionChangeReason =
  'item-press' | 'item-key' | 'clear' | 'select-all' | 'imperative';

export interface SelectionBehaviorOptions {
  readonly mode?: SelectionMode | undefined;
  readonly selectedKeys?: readonly string[] | undefined;
  readonly defaultSelectedKeys?: readonly string[] | undefined;
  readonly deselectable?: boolean | undefined;
  readonly maxSelected?: number | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly onSelectedKeysChange?:
    | ((keys: readonly string[], details: ChangeDetails<SelectionChangeReason>) => void)
    | undefined;
}

export interface SelectionStateSlice {
  readonly mode: SelectionMode;
  readonly selectedKeys: readonly string[];
  readonly highlightedKey: string | null;
  readonly deselectable: boolean;
  readonly maxSelected: number | null;
  readonly disabled: boolean;
  readonly readOnly: boolean;
}

export interface SelectionBehavior {
  readonly getSelectedKeys: () => readonly string[];
  readonly getPrimaryValue: () => string | null;
  readonly getHighlightedKey: () => string | null;
  readonly isSelected: (key: string) => boolean;
  readonly isHighlighted: (key: string) => boolean;
  readonly setHighlightedKey: (key: string | null) => void;
  readonly selectKey: (
    key: string,
    details?: ChangeDispatchOptions<SelectionChangeReason>,
  ) => boolean;
  readonly toggleKey: (
    key: string,
    details?: ChangeDispatchOptions<SelectionChangeReason>,
  ) => boolean;
  readonly selectAll: (
    keys: readonly string[],
    details?: ChangeDispatchOptions<SelectionChangeReason>,
  ) => boolean;
  readonly clearSelection: (details?: ChangeDispatchOptions<SelectionChangeReason>) => boolean;
}

/**
 * Produces initial `SelectionStateSlice` from options.
 */
export function initialSelectionState(options: SelectionBehaviorOptions): SelectionStateSlice {
  const mode: SelectionMode = options.mode === 'multiple' ? 'multiple' : 'single';
  const raw = options.selectedKeys ?? options.defaultSelectedKeys ?? [];
  const normalized = normalizeSelectedKeys(raw, mode, options.maxSelected);
  return {
    mode,
    selectedKeys: normalized,
    highlightedKey: normalized[0] ?? null,
    deselectable: options.deselectable === true,
    maxSelected: normalizeMax(options.maxSelected),
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
  };
}

/**
 * Produces synced partial `SelectionStateSlice` when options update.
 */
export function syncSelectionState(
  options: SelectionBehaviorOptions,
): Partial<SelectionStateSlice> {
  const mode: SelectionMode = options.mode === 'multiple' ? 'multiple' : 'single';
  return {
    mode,
    ...(options.selectedKeys !== undefined
      ? { selectedKeys: normalizeSelectedKeys(options.selectedKeys, mode, options.maxSelected) }
      : {}),
    deselectable: options.deselectable === true,
    maxSelected: normalizeMax(options.maxSelected),
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
  };
}

/**
 * Creates a reusable single/multiple selection controller keeping keyboard
 * highlight distinct from committed selection.
 */
export function createSelection<
  Options extends SelectionBehaviorOptions,
  State extends SelectionStateSlice,
>(
  context: Pick<PrimitiveContext<Options, State>, 'store' | 'options' | 'isControlled'> &
    Partial<Pick<PrimitiveContext<Options, State>, 'onOptions'>>,
): SelectionBehavior {
  const change = createChange(context);

  const getSelectedKeys = (): readonly string[] => change.latest('selectedKeys');
  const canMutate = (): boolean => {
    const s = context.store.get();
    return !(s.disabled || s.readOnly);
  };

  const commitKeys = (
    next: readonly string[],
    details?: ChangeDispatchOptions<SelectionChangeReason>,
  ): boolean => {
    if (!canMutate()) return false;
    const s = context.store.get();
    const clean = normalizeSelectedKeys(next, s.mode, s.maxSelected ?? undefined);
    return change('selectedKeys', clean as State['selectedKeys'], {
      reason: details?.reason ?? 'imperative',
      source: details?.source,
    });
  };

  const selectKey = (
    key: string,
    details?: ChangeDispatchOptions<SelectionChangeReason>,
  ): boolean => {
    if (!canMutate()) return false;
    const s = context.store.get();
    if (s.mode === 'single') {
      return commitKeys([key], details);
    }
    const cur = getSelectedKeys();
    if (cur.includes(key)) return false;
    if (s.maxSelected !== null && cur.length >= s.maxSelected) return false;
    return commitKeys([...cur, key], details);
  };

  const toggleKey = (
    key: string,
    details?: ChangeDispatchOptions<SelectionChangeReason>,
  ): boolean => {
    if (!canMutate()) return false;
    const s = context.store.get();
    const cur = getSelectedKeys();
    const exists = cur.includes(key);
    if (s.mode === 'single') {
      if (exists) {
        return s.deselectable ? commitKeys([], details) : false;
      }
      return commitKeys([key], details);
    }
    if (exists) {
      return commitKeys(
        cur.filter((k) => k !== key),
        details,
      );
    }
    if (s.maxSelected !== null && cur.length >= s.maxSelected) {
      return false;
    }
    return commitKeys([...cur, key], details);
  };

  return {
    getSelectedKeys,
    getPrimaryValue: () => getSelectedKeys()[0] ?? null,
    getHighlightedKey: () => context.store.get().highlightedKey,
    isSelected: (key: string) => getSelectedKeys().includes(key),
    isHighlighted: (key: string) => context.store.get().highlightedKey === key,
    setHighlightedKey: (key: string | null) => {
      if (!context.store.get().disabled || key === null) {
        context.store.set({ highlightedKey: key } as unknown as Partial<State>);
      }
    },
    selectKey,
    toggleKey,
    selectAll: (keys, details) => {
      if (context.store.get().mode !== 'multiple') return false;
      return commitKeys(keys, { reason: details?.reason ?? 'select-all', source: details?.source });
    },
    clearSelection: (details) =>
      commitKeys([], { reason: details?.reason ?? 'clear', source: details?.source }),
  };
}

function normalizeMax(maxSelected: number | undefined): number | null {
  if (maxSelected === undefined || !Number.isFinite(maxSelected) || maxSelected < 1) {
    return null;
  }
  return Math.trunc(maxSelected);
}

function normalizeSelectedKeys(
  raw: readonly string[],
  mode: SelectionMode,
  maxSelected: number | undefined,
): string[] {
  const unique = [...new Set(raw.filter((k) => k.length > 0))];
  if (mode === 'single') {
    return unique.slice(0, 1);
  }
  const cap = normalizeMax(maxSelected);
  return cap !== null ? unique.slice(0, cap) : unique;
}
