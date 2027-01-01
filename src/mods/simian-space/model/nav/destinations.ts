/**
 * Single authoritative table of top-level navigation destinations for Simian Space.
 * The left rail (`views/shell/rail.ts`), number key shortcuts (`model/focus/keys.ts`),
 * and focus path (`model/focus/path.ts`) all derive from this table so adding or
 * reordering a destination is a single-line change.
 *
 * Imports ONLY from `model/` (zero `io/`, `ui/`, `herdr`, or `gpui-kit` imports).
 */

import { ICONS } from '../assets.ts';
import type { TopTab } from '../types.ts';

export interface NavDestinationSpec {
  readonly id: TopTab;
  readonly label: string;
  readonly title: string;
  readonly icon: string;
  readonly summary: string;
}

/**
 * Ordered top-level destinations. Number shortcuts (`1..N`) and rail grid
 * positions derive directly from array order.
 */
export const NAV_DESTINATIONS: readonly NavDestinationSpec[] = [
  {
    id: 'universe',
    label: 'Universe',
    title: 'UNIVERSE',
    icon: ICONS.universe,
    summary: 'Machines, systems, planets, and moons',
  },
  {
    id: 'tree',
    label: 'Tree',
    title: 'TREE',
    icon: ICONS.tree,
    summary: 'Expand machine and system branches to inspect agents',
  },
  {
    id: 'factories',
    label: 'Factories',
    title: 'FACTORY',
    icon: ICONS.factory,
    summary: 'Burndown production lines and cards',
  },
  {
    id: 'agents',
    label: 'Agents',
    title: 'AGENTS',
    icon: ICONS.agents,
    summary: 'Priority table across all machines',
  },
  {
    id: 'events',
    label: 'Events',
    title: 'EVENTS',
    icon: ICONS.events,
    summary: 'Latest reported agent states',
  },
  {
    id: 'settings',
    label: 'Settings',
    title: 'SETTINGS',
    icon: ICONS.settings,
    summary: 'Setup, components, guide, and about',
  },
] as const;

const DESTINATION_BY_ID: ReadonlyMap<TopTab, NavDestinationSpec> = new Map(
  NAV_DESTINATIONS.map((dest) => [dest.id, dest]),
);

/** Returns the 1-based digit key bound to the destination at `index`. */
export function destinationShortcutKey(index: number): string {
  return String(index + 1);
}

/** Formats the rail tooltip and keyboard focus hint for one destination. */
export function destinationHint(spec: NavDestinationSpec, index: number): string {
  return `${spec.summary} · Key ${destinationShortcutKey(index)}`;
}

/** Computes the 2D grid coordinate of a destination for the rail focus stop. */
export function destinationGridCell(
  index: number,
  columns: 1 | 2,
): { readonly col: number; readonly row: number } {
  return columns === 2 ? { col: index % 2, row: Math.floor(index / 2) } : { col: index, row: 0 };
}

/** Returns the header title for a top-level destination. */
export function destinationTitle(tab: TopTab): string {
  return DESTINATION_BY_ID.get(tab)?.title ?? 'UNIVERSE';
}
