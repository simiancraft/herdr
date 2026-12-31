/**
 * Pure selection, active factory, and cold-start system resolution over `SnapshotIndex`.
 * Imports ONLY `../factory/totals.ts`, `../types.ts`, and `./snapshot-index.ts`.
 */

import { decisionStations } from '../factory/totals.ts';
import type {
  AttentionItem,
  Body,
  Card,
  ExchangeItem,
  Factory,
  Machine,
  SelectionTarget,
  SimianSpaceSnapshot,
  Station,
  System,
  TimelineEvent,
  WorkstationItem,
} from '../types.ts';
import type { FactoryIndex, SnapshotIndex } from './snapshot-index.ts';

type ResolvedSelection =
  | { kind: 'none' }
  | { kind: 'machine'; machine: Machine }
  | { kind: 'system'; system: System }
  | { kind: 'body'; body: Body }
  | { kind: 'exchange'; exchange: ExchangeItem }
  | { kind: 'workstation'; workstation: WorkstationItem }
  | {
      kind: 'station';
      factory: Factory;
      factoryIndex: FactoryIndex;
      station: Station | null;
      cards: readonly Card[];
      unclassified: boolean;
    }
  | {
      kind: 'unclassified';
      factory: Factory;
      factoryIndex: FactoryIndex;
      cards: readonly Card[];
    }
  | {
      kind: 'decisions';
      factory: Factory;
      stations: readonly Station[];
    }
  | {
      kind: 'card';
      factory: Factory;
      factoryIndex: FactoryIndex;
      card: Card;
      fromStation: Station | null;
    }
  | { kind: 'attention'; items: readonly AttentionItem[] }
  | { kind: 'event'; event: TimelineEvent }
  | { kind: 'gone'; what: string };

export function showsFactoryOverview(
  snapshot: SimianSpaceSnapshot,
  tab: string,
  factoryId: string | null,
): boolean {
  return (
    (snapshot.mode === 'demo' || snapshot.registered === true) &&
    tab === 'factories' &&
    factoryId === null
  );
}

/** Resolves the active factory in O(1), retaining the single live board fallback during setup. */
export function activeFactory(
  snapshot: SimianSpaceSnapshot,
  index: SnapshotIndex,
  factoryId: string | null,
): Factory | null {
  if (factoryId !== null) {
    const found = index.factoryById.get(factoryId);
    if (found !== undefined) return found;
  }
  return factoryId === null && snapshot.mode === 'live' && !snapshot.registered
    ? (snapshot.factories[0] ?? null)
    : null;
}

/**
 * Resolves the primary system shortcut for the left rail on Universe overview.
 * Prefers a space Herdr marks `active: true` (labeled 'Current system'); otherwise falls
 * back to the highest-priority system with agents, labeled honestly as 'System with agents'.
 */
export function resolveColdStartSystem(snapshot: SimianSpaceSnapshot): {
  heading: 'Current system' | 'System with agents';
  system: System;
  machineName: string;
} | null {
  const active = snapshot.systems.find((s) => s.active);
  if (active !== undefined) {
    return {
      heading: 'Current system',
      system: active,
      machineName: active.machineName,
    };
  }
  let best: System | null = null;
  for (const sys of snapshot.systems) {
    const total = sys.planetIds.length + sys.moonCount;
    if (total === 0) continue;
    const bestTotal = best !== null ? best.planetIds.length + best.moonCount : -1;
    if (
      best === null ||
      sys.attentionCount > best.attentionCount ||
      (sys.attentionCount === best.attentionCount &&
        sys.liveWorkingCount > best.liveWorkingCount) ||
      (sys.attentionCount === best.attentionCount &&
        sys.liveWorkingCount === best.liveWorkingCount &&
        total > bestTotal)
    ) {
      best = sys;
    }
  }
  if (best === null) return null;
  return {
    heading: 'System with agents',
    system: best,
    machineName: best.machineName,
  };
}

/**
 * Resolves any `SelectionTarget` in O(1) through `SnapshotIndex`.
 * Returns `{ kind: 'gone', what }` whenever a referenced id is no longer present.
 */
export function resolveSelection(
  selection: SelectionTarget,
  snapshot: SimianSpaceSnapshot,
  index: SnapshotIndex,
): ResolvedSelection {
  switch (selection.kind) {
    case 'none':
      return { kind: 'none' };
    case 'machine': {
      const machine = index.machineById.get(selection.machineId);
      return machine !== undefined
        ? { kind: 'machine', machine }
        : { kind: 'gone', what: 'Machine' };
    }
    case 'system': {
      const system = index.systemById.get(selection.systemId);
      return system !== undefined ? { kind: 'system', system } : { kind: 'gone', what: 'System' };
    }
    case 'body': {
      const body = index.bodyById.get(selection.bodyId);
      return body !== undefined ? { kind: 'body', body } : { kind: 'gone', what: 'Agent' };
    }
    case 'exchange': {
      const exchange = index.exchangeById.get(selection.exchangeId);
      return exchange !== undefined
        ? { kind: 'exchange', exchange }
        : { kind: 'gone', what: 'Exchange' };
    }
    case 'workstation': {
      const workstation = index.workstationById.get(selection.workstationId);
      return workstation !== undefined
        ? { kind: 'workstation', workstation }
        : { kind: 'gone', what: 'Workstation' };
    }
    case 'station': {
      const factory = index.factoryById.get(selection.factoryId);
      const factoryIndex = index.factoryIndexById.get(selection.factoryId);
      if (factory === undefined || factoryIndex === undefined) {
        return { kind: 'gone', what: 'Station' };
      }
      if (selection.stationId === 'UNCLASSIFIED') {
        return {
          kind: 'station',
          factory,
          factoryIndex,
          station: null,
          cards: factoryIndex.unclassifiedCards,
          unclassified: true,
        };
      }
      const station = factoryIndex.stationById.get(selection.stationId);
      if (station === undefined) {
        return { kind: 'gone', what: 'Station' };
      }
      return {
        kind: 'station',
        factory,
        factoryIndex,
        station,
        cards: factoryIndex.cardsByStation.get(station.id) ?? [],
        unclassified: false,
      };
    }
    case 'unclassified': {
      const factory = index.factoryById.get(selection.factoryId);
      const factoryIndex = index.factoryIndexById.get(selection.factoryId);
      if (factory === undefined || factoryIndex === undefined) {
        return { kind: 'gone', what: 'Factory' };
      }
      return {
        kind: 'unclassified',
        factory,
        factoryIndex,
        cards: factoryIndex.unclassifiedCards,
      };
    }
    case 'decisions': {
      const factory = index.factoryById.get(selection.factoryId);
      if (factory === undefined) {
        return { kind: 'gone', what: 'Factory' };
      }
      return {
        kind: 'decisions',
        factory,
        stations: decisionStations(factory),
      };
    }
    case 'card': {
      const factory = index.factoryById.get(selection.factoryId);
      const factoryIndex = index.factoryIndexById.get(selection.factoryId);
      if (factory === undefined || factoryIndex === undefined) {
        return { kind: 'gone', what: 'Card' };
      }
      const card = factoryIndex.cardById.get(selection.cardId);
      if (card === undefined) {
        return { kind: 'gone', what: 'Card' };
      }
      const fromStation =
        selection.fromStationId !== null
          ? (factoryIndex.stationById.get(selection.fromStationId) ?? null)
          : null;
      return {
        kind: 'card',
        factory,
        factoryIndex,
        card,
        fromStation,
      };
    }
    case 'attention':
      return { kind: 'attention', items: snapshot.attentionQueue };
    case 'event': {
      const event = index.eventById.get(selection.eventId);
      return event !== undefined ? { kind: 'event', event } : { kind: 'gone', what: 'Event' };
    }
  }
}
