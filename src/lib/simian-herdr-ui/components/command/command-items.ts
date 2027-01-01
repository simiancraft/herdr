/** The items of a command palette: which match a query, how they are grouped, and which is active. */

export interface CommandItem {
  readonly id: string;
  readonly label: string;
  readonly group?: string | undefined;
  readonly description?: string | undefined;
  readonly glyph?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly shortcutKeys?: readonly string[] | undefined;
  readonly shortcutJoiner?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onSelect?: ((id: string) => void) | undefined;
}

/** Filters command items case-insensitively across label, group, description, and keywords. */
export function filterCommandItems(
  items: readonly CommandItem[],
  query: string,
): readonly CommandItem[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return items;
  return items.filter((item) => {
    const haystack = [
      item.label,
      item.group ?? '',
      item.description ?? '',
      ...(item.keywords ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function groupItems(items: readonly CommandItem[]) {
  const map = new Map<string, { label: string; items: CommandItem[] }>();
  for (const item of items) {
    const label = (item.group ?? '').trim();
    const bucket = map.get(label);
    if (bucket !== undefined) bucket.items.push(item);
    else map.set(label, { label, items: [item] });
  }
  return [...map.values()].map((e, i) => ({
    key: e.label.length > 0 ? `${i + 1}-${e.label}` : `ungrouped-${i + 1}`,
    label: e.label,
    items: e.items as readonly CommandItem[],
  }));
}

export function firstEnabledId(items: readonly CommandItem[]): string | null {
  return orderedEnabled(items)[0]?.id ?? null;
}

export function resolveActive(
  items: readonly CommandItem[],
  requested: string | null | undefined,
): string | null {
  if (requested === null) return null;
  if (requested !== undefined && items.some((i) => i.id === requested && i.disabled !== true)) {
    return requested;
  }
  return firstEnabledId(items);
}

export function computeStepActive(
  items: readonly CommandItem[],
  currentId: string | null,
  move: number | 'first' | 'last',
): string | null {
  const enabled = orderedEnabled(items);
  if (enabled.length === 0) return null;
  if (move === 'first') return enabled[0]?.id ?? null;
  if (move === 'last') return enabled[enabled.length - 1]?.id ?? null;
  const cur = enabled.findIndex((i) => i.id === currentId);
  const idx =
    cur === -1
      ? move >= 0
        ? 0
        : enabled.length - 1
      : (((cur + move) % enabled.length) + enabled.length) % enabled.length;
  return enabled[idx]?.id ?? null;
}

function orderedEnabled(items: readonly CommandItem[]): readonly CommandItem[] {
  return groupItems(items).flatMap((b) => b.items.filter((i) => i.disabled !== true));
}
