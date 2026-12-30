/**
 * Pure host-availability and Last-known attention predicates for Simian Space.
 * Imports ONLY types from `../types.ts` and `./snapshot-index.ts`
 * (zero `herdr` or `gpui-kit` deps).
 */

import type { AttentionItem, Machine, System } from '../types.ts';
import type { SnapshotIndex } from './snapshot-index.ts';

/**
 * Returns true if and only if the body's or attention item's HOST machine (`machineId`,
 * where its state report originates) is unavailable.
 */
export function isHostUnavailable(
  item: { readonly machineId: string },
  index: Pick<SnapshotIndex, 'machineById'>,
): boolean {
  return index.machineById.get(item.machineId)?.connection === 'unavailable';
}

/**
 * Returns true when `items` is non-empty and EVERY item's HOST machine is unavailable.
 * Shared by the planet/moon helper pill so its `'! N · Last known'` rule matches badges.
 */
export function areAllHostsUnavailable(
  items: readonly { readonly machineId: string }[],
  index: Pick<SnapshotIndex, 'machineById'>,
): boolean {
  if (items.length === 0) return false;
  for (const item of items) {
    if (!isHostUnavailable(item, index)) return false;
  }
  return true;
}

export interface AttentionUnavailableSummary {
  readonly counted: number;
  readonly unavailableHostCount: number;
  readonly allUnavailable: boolean;
  readonly mixed: boolean;
}

/**
 * Summarizes how many attention requests attributed to `machine` come from unavailable hosts.
 * - `allUnavailable` is true when `machine.attentionCount > 0` and EVERY counted request is
 *   hosted on an unavailable machine, regardless of `machine.connection`.
 * - `mixed` is true when some (but not all) counted requests come from unavailable hosts.
 */
export function summarizeMachineAttentionUnavailable(
  machine: Pick<Machine, 'id' | 'connection' | 'attentionCount'>,
  attentionQueue: readonly Pick<AttentionItem, 'machineId' | 'placedMachineId'>[],
  index: Pick<SnapshotIndex, 'machineById'>,
): AttentionUnavailableSummary {
  if (machine.attentionCount <= 0) {
    return { counted: 0, unavailableHostCount: 0, allUnavailable: false, mixed: false };
  }
  let counted = 0;
  let unavailableHostCount = 0;
  for (const item of attentionQueue) {
    if (item.placedMachineId !== machine.id) continue;
    counted += 1;
    if (isHostUnavailable(item, index)) {
      unavailableHostCount += 1;
    }
  }
  if (counted === 0) {
    return { counted: 0, unavailableHostCount: 0, allUnavailable: false, mixed: false };
  }
  return {
    counted,
    unavailableHostCount,
    allUnavailable: unavailableHostCount === counted,
    mixed: unavailableHostCount > 0 && unavailableHostCount < counted,
  };
}

/**
 * Decides whether a machine's attention badge should read `'! N · Last known'`
 * rather than plain `'! N needs/need you'`: true when the machine counts at least one
 * request and every counted request is hosted on an unavailable machine, regardless of the
 * machine's own connection state.
 */
export function isMachineAttentionLastKnown(
  machine: Pick<Machine, 'id' | 'connection' | 'attentionCount'>,
  attentionQueue: readonly Pick<AttentionItem, 'machineId' | 'placedMachineId'>[],
  index: Pick<SnapshotIndex, 'machineById'>,
): boolean {
  return summarizeMachineAttentionUnavailable(machine, attentionQueue, index).allUnavailable;
}

/**
 * Summarizes how many attention requests attributed to `system` come from unavailable hosts,
 * using the builder's `attentionCount` and `unavailableAttentionCount`.
 */
export function summarizeSystemAttentionUnavailable(
  system: Pick<System, 'attentionCount' | 'unavailableAttentionCount'>,
): AttentionUnavailableSummary {
  if (system.attentionCount <= 0) {
    return { counted: 0, unavailableHostCount: 0, allUnavailable: false, mixed: false };
  }
  const unavailableHostCount = Math.max(
    0,
    Math.min(system.attentionCount, system.unavailableAttentionCount),
  );
  return {
    counted: system.attentionCount,
    unavailableHostCount,
    allUnavailable: unavailableHostCount === system.attentionCount,
    mixed: unavailableHostCount > 0 && unavailableHostCount < system.attentionCount,
  };
}

/**
 * Decides whether a system card's attention badge should read `'! N · Last known'`:
 * true when the system counts at least one request and every counted request in that
 * system is hosted on an unavailable machine, read directly from the builder's counts.
 */
export function isSystemAttentionLastKnown(
  system: Pick<System, 'attentionCount' | 'unavailableAttentionCount'>,
): boolean {
  return summarizeSystemAttentionUnavailable(system).allUnavailable;
}
