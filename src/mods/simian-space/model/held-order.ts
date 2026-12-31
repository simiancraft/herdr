/**
 * An order that holds while a screen is shown, so that nothing moves away under the pointer when
 * a state changes. It holds ids, never the things themselves.
 */

export interface HeldOrder {
  /** What is ordered, such as one system; another scope starts a new order. */
  readonly scope: string;
  readonly ids: readonly string[];
}

/**
 * The first order puts the ids that come `first` ahead and keeps the given order otherwise. Later
 * every id keeps its place: a new one goes to the end, and one that is gone leaves. To order
 * anew, pass `null`.
 */
export function holdOrder(
  held: HeldOrder | null,
  scope: string,
  ids: readonly string[],
  first: (id: string) => boolean,
): HeldOrder {
  if (held === null || held.scope !== scope || held.ids.length === 0) {
    return { scope, ids: firstOnes(ids, first) };
  }
  const present = new Set(ids);
  const known = new Set(held.ids);
  const next = [...held.ids.filter((id) => present.has(id)), ...ids.filter((id) => !known.has(id))];
  const same = next.length === held.ids.length && next.every((id, at) => id === held.ids[at]);
  return same ? held : { scope, ids: next };
}

/** Those that come `first` ahead of the others; otherwise the given order stays. */
export function firstOnes<T>(items: readonly T[], first: (item: T) => boolean): readonly T[] {
  return [...items.filter(first), ...items.filter((item) => !first(item))];
}
