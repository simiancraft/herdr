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

/** Like a later `holdOrder`, but an id that is gone keeps its place too, until a new order. */
export function keepPlaces(held: HeldOrder, ids: readonly string[]): HeldOrder {
  const known = new Set(held.ids);
  const added = ids.filter((id) => !known.has(id));
  return added.length === 0 ? held : { scope: held.scope, ids: [...held.ids, ...added] };
}

/** Whether ordering anew would change something, also when it only took out what is gone. */
export function outOfDate(held: HeldOrder, ids: readonly string[]): boolean {
  return !sameIds(held.ids, ids);
}

/** The order one scrolling area drew last, and the visit it belongs to. */
export interface DrawnOrder {
  /** Counts how often the order was dropped because the person looked away. */
  readonly visit: number;
  readonly ids: readonly string[];
}

/**
 * Where an area stands on a new visit: an old offset means nothing in another order, so it shows
 * the selected one, else the first. `null` keeps the offset, also when the order came out equal.
 */
export function visitStart(
  prior: DrawnOrder | null,
  next: DrawnOrder,
  selected: string | null,
): number | null {
  const at = selected === null ? -1 : next.ids.indexOf(selected);
  if (prior === null) return at < 0 ? null : at;
  if (prior.visit === next.visit || sameIds(prior.ids, next.ids)) return null;
  return Math.max(0, at);
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, at) => id === b[at]);
}
