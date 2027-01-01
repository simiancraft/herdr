/** The keys of a virtual list's items: where each stands, and which one a key press leads to. */

import type { VirtualWindowMetrics } from '../../behaviors/virtualizer.ts';

/** The keys of a list in their order, and the ones that cannot be highlighted. */
interface ListKeys {
  readonly itemKeys: readonly string[];
  readonly disabledKeySet: ReadonlySet<string>;
}

const ITEM_META_CACHE = new WeakMap<
  readonly unknown[],
  { readonly itemKeys: readonly string[]; readonly disabledKeys: readonly string[] }
>();

export function extractItemMeta<T>(
  items: readonly T[],
  getKey: ((item: T, index: number) => string) | undefined,
  isDisabled: ((item: T, index: number) => boolean) | undefined,
): { readonly itemKeys: readonly string[]; readonly disabledKeys: readonly string[] } {
  if (getKey === undefined && isDisabled === undefined) {
    const cached = ITEM_META_CACHE.get(items as readonly unknown[]);
    if (cached !== undefined) {
      return cached;
    }
  }
  const itemKeys: string[] = [];
  const disabledKeys: string[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item === undefined) continue;
    const key =
      getKey !== undefined
        ? getKey(item, i)
        : typeof item === 'object' &&
            item !== null &&
            'key' in item &&
            typeof (item as { key?: unknown }).key === 'string'
          ? (item as { key: string }).key
          : String(i);
    itemKeys.push(key);
    const dis =
      isDisabled !== undefined
        ? isDisabled(item, i)
        : typeof item === 'object' &&
          item !== null &&
          'disabled' in item &&
          (item as { disabled?: unknown }).disabled === true;
    if (dis) disabledKeys.push(key);
  }
  const result = { itemKeys, disabledKeys };
  if (getKey === undefined && isDisabled === undefined) {
    ITEM_META_CACHE.set(items as readonly unknown[], result);
  }
  return result;
}

const KEY_INDEX_CACHE = new WeakMap<readonly string[], ReadonlyMap<string, number>>();

export function indexKeys(keys: readonly string[]): ReadonlyMap<string, number> {
  const cached = KEY_INDEX_CACHE.get(keys);
  if (cached !== undefined) {
    return cached;
  }
  const map = new Map<string, number>();
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (k !== undefined) map.set(k, i);
  }
  KEY_INDEX_CACHE.set(keys, map);
  return map;
}

export function pickHighlight(
  keys: readonly string[],
  keyToIndex: ReadonlyMap<string, number>,
  disabled: ReadonlySet<string>,
  explicit: string | null | undefined,
  selected: string | null,
): string | null {
  if (explicit === null) return null;
  if (explicit !== undefined && keyToIndex.has(explicit) && !disabled.has(explicit))
    return explicit;
  if (selected !== null && keyToIndex.has(selected) && !disabled.has(selected)) return selected;
  return keys.find((k) => !disabled.has(k)) ?? null;
}

export function findEnabled(s: ListKeys, from: number, step: 1 | -1): number {
  for (let i = from; i >= 0 && i < s.itemKeys.length; i += step) {
    const k = s.itemKeys[i];
    if (k !== undefined && !s.disabledKeySet.has(k)) return i;
  }
  return -1;
}

export function stepPage(
  s: ListKeys & { readonly viewportHeight: number },
  metrics: VirtualWindowMetrics,
  cur: number,
  dir: 1 | -1,
): number {
  const count = s.itemKeys.length;
  const base = dir === 1 ? Math.max(0, cur) : cur < 0 ? count - 1 : cur;
  const targetPx = Math.max(0, (metrics.itemOffsets[base] ?? 0) + dir * s.viewportHeight);
  let idx = Math.max(0, Math.min(count - 1, base + dir));
  while (
    dir === 1
      ? idx < count - 1 && (metrics.itemOffsets[idx] ?? 0) < targetPx
      : idx > 0 && (metrics.itemOffsets[idx] ?? 0) > targetPx
  ) {
    idx += dir;
  }
  const primary = findEnabled(s, idx, dir);
  const next = primary !== -1 ? primary : findEnabled(s, idx, (dir * -1) as 1 | -1);
  return next !== -1 && (cur < 0 || (dir === 1 ? next >= base : next <= base)) ? next : -1;
}
