/**
 * Pure factory phase ordering, diagram edge selection, blueprint phase routes,
 * default collapsed phases, and station exit target classification.
 * Imports ONLY types from `../blueprint.data.ts` and `../types.ts`.
 */

import type { Blueprint, BlueprintLane } from '../blueprint.data.ts';
import type { Factory, Phase, Station, StationRole } from '../types.ts';

const VALID_STATION_ROLES: ReadonlySet<StationRole> = new Set([
  'work',
  'decision',
  'parked',
  'dlq',
  'done',
  'unknown',
]);

function isBlueprintRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readBlueprintString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseBlueprintRole(value: unknown): StationRole {
  return typeof value === 'string' && VALID_STATION_ROLES.has(value as StationRole)
    ? (value as StationRole)
    : 'unknown';
}

function sanitizeBlueprintEdges(
  raw: unknown,
): { from: string; to: string; event: string; guard: string | null }[] {
  if (!Array.isArray(raw)) return [];
  const out: { from: string; to: string; event: string; guard: string | null }[] = [];
  for (const entry of raw) {
    if (!isBlueprintRecord(entry)) continue;
    const from = readBlueprintString(entry.from);
    const to = readBlueprintString(entry.to);
    const event = readBlueprintString(entry.event);
    if (from === null || to === null || event === null) continue;
    const guard = readBlueprintString(entry.guard);
    out.push({ from, to, event, guard });
  }
  return out;
}

/**
 * Validates and normalizes a `Blueprint` value at the boundary so malformed containers,
 * wrong primitive types, or duplicate lane/phase keys never throw or emit duplicate stations.
 */
export function sanitizeBlueprint(raw: unknown): Blueprint {
  if (!isBlueprintRecord(raw)) {
    return {
      source: { machine: '', lanes: '' },
      contentDigest: '',
      phases: [],
      lanes: [],
      edges: [],
      globalEdges: [],
    };
  }

  const rawSource = isBlueprintRecord(raw.source) ? raw.source : null;
  const source = {
    machine: rawSource !== null && typeof rawSource.machine === 'string' ? rawSource.machine : '',
    lanes: rawSource !== null && typeof rawSource.lanes === 'string' ? rawSource.lanes : '',
  };
  const contentDigest = typeof raw.contentDigest === 'string' ? raw.contentDigest : '';

  const phases: { key: string; label: string; emoji: string; color: string }[] = [];
  const seenPhaseKeys = new Set<string>();
  if (Array.isArray(raw.phases)) {
    for (const entry of raw.phases) {
      if (!isBlueprintRecord(entry)) continue;
      const key = readBlueprintString(entry.key);
      if (key === null || seenPhaseKeys.has(key)) continue;
      seenPhaseKeys.add(key);
      phases.push({
        key,
        label: readBlueprintString(entry.label) ?? key,
        emoji: typeof entry.emoji === 'string' ? entry.emoji : '',
        color: typeof entry.color === 'string' ? entry.color : '',
      });
    }
  }

  const lanes: BlueprintLane[] = [];
  const seenLaneKeys = new Set<string>();
  if (Array.isArray(raw.lanes)) {
    for (const entry of raw.lanes) {
      if (!isBlueprintRecord(entry)) continue;
      const key = readBlueprintString(entry.key);
      const phase = readBlueprintString(entry.phase);
      const name = readBlueprintString(entry.name);
      if (key === null || phase === null || name === null || seenLaneKeys.has(key)) continue;
      seenLaneKeys.add(key);
      lanes.push({
        key,
        phase,
        name,
        label: readBlueprintString(entry.label) ?? name,
        state: typeof entry.state === 'string' ? entry.state : '',
        role: parseBlueprintRole(entry.role),
      });
    }
  }

  return {
    source,
    contentDigest,
    phases,
    lanes,
    edges: sanitizeBlueprintEdges(raw.edges),
    globalEdges: sanitizeBlueprintEdges(raw.globalEdges),
  };
}

export function defaultCollapsedPhases(factory: Factory): Set<string> {
  const collapsed = new Set<string>();
  for (const phase of factory.phases) {
    if (phase.collapsedByDefault) {
      collapsed.add(phase.id);
    }
  }
  return collapsed;
}

interface PhaseRoute {
  fromPhase: string;
  toPhase: string;
  edgeCount: number;
  events: string[];
}

export interface PhaseRoutesSummary {
  routes: PhaseRoute[];
  toReconcile: PhaseRoute[];
  fromReconcile: PhaseRoute[];
}

const RECONCILE_STATE = 'ticket.reconcile';

export function phaseRoutes(blueprint: Blueprint): PhaseRoutesSummary {
  const safeBlueprint = sanitizeBlueprint(blueprint);
  const phaseByLaneKey = new Map<string, string>();
  const phaseByCompoundState = new Map<string, string>();

  for (const lane of safeBlueprint.lanes) {
    phaseByLaneKey.set(lane.key, lane.phase);
    const lastDot = lane.state.lastIndexOf('.');
    if (lastDot > 0) {
      const parentState = lane.state.slice(0, lastDot);
      if (!phaseByCompoundState.has(parentState)) {
        phaseByCompoundState.set(parentState, lane.phase);
      }
    }
  }

  const resolvePhaseOrReconcile = (node: string): string | null => {
    if (node === RECONCILE_STATE) return RECONCILE_STATE;
    return phaseByLaneKey.get(node) ?? phaseByCompoundState.get(node) ?? null;
  };

  interface RouteBucket {
    route: PhaseRoute;
    eventSet: Set<string>;
  }

  const addEdge = (
    buckets: Map<string, RouteBucket>,
    fromPhase: string,
    toPhase: string,
    event: string,
  ): void => {
    const key = `${fromPhase}->${toPhase}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        route: { fromPhase, toPhase, edgeCount: 0, events: [] },
        eventSet: new Set<string>(),
      };
      buckets.set(key, bucket);
    }
    bucket.route.edgeCount += 1;
    if (!bucket.eventSet.has(event)) {
      bucket.eventSet.add(event);
      bucket.route.events.push(event);
    }
  };

  const interPhaseBuckets = new Map<string, RouteBucket>();
  const toReconcileBuckets = new Map<string, RouteBucket>();
  const fromReconcileBuckets = new Map<string, RouteBucket>();

  for (const edge of safeBlueprint.edges) {
    const fromNode = resolvePhaseOrReconcile(edge.from);
    const toNode = resolvePhaseOrReconcile(edge.to);
    if (fromNode === null || toNode === null) continue;
    if (fromNode === toNode) continue;

    if (fromNode === RECONCILE_STATE) {
      addEdge(fromReconcileBuckets, fromNode, toNode, edge.event);
    } else if (toNode === RECONCILE_STATE) {
      addEdge(toReconcileBuckets, fromNode, toNode, edge.event);
    } else {
      addEdge(interPhaseBuckets, fromNode, toNode, edge.event);
    }
  }

  return {
    routes: [...interPhaseBuckets.values()].map((b) => b.route),
    toReconcile: [...toReconcileBuckets.values()].map((b) => b.route),
    fromReconcile: [...fromReconcileBuckets.values()].map((b) => b.route),
  };
}

export interface DiagramEdge {
  from: string;
  to: string;
  stationPairs: number;
  subdued: boolean;
  rework?: boolean;
}

/** True when a real exit moves from the Review phase back to the Work/Build phase. */
export function isReviewReworkExit(fromPhaseId: string, toPhaseId: string): boolean {
  return (
    fromPhaseId === 'phase-review' && (toPhaseId === 'phase-work' || toPhaseId === 'phase-build')
  );
}

export interface SelectDiagramEdgesOptions {
  focusPhaseId?: string | null;
  focusStationId?: string | null;
}

const RIGHT_COLUMN_ORDER: ReadonlyMap<string, number> = new Map([
  ['phase-human', 0],
  ['phase-panel', 1],
  ['phase-dead-letters', 2],
]);

/**
 * Returns factory phases in diagram reading order:
 * - Carving and Delivery preserve blueprint workflow order.
 * - Decisions column places Human above Panel above Dead letters to minimize crossings,
 *   followed by any additional decision or board-only phases in their existing order.
 */
export function orderedDiagramPhases(factory: Factory): Phase[] {
  const carving: Phase[] = [];
  const delivery: Phase[] = [];
  const decisions: Phase[] = [];

  for (const phase of factory.phases) {
    if (phase.column === 'carving') carving.push(phase);
    else if (phase.column === 'delivery') delivery.push(phase);
    else decisions.push(phase);
  }

  decisions.sort((a, b) => {
    const rankA = RIGHT_COLUMN_ORDER.get(a.id) ?? 100;
    const rankB = RIGHT_COLUMN_ORDER.get(b.id) ?? 100;
    return rankA - rankB;
  });

  return [...carving, ...delivery, ...decisions];
}

interface PhasePairAggregate {
  from: string;
  to: string;
  stationPairs: number;
  allUnavailable: boolean;
}

function collectInterPhaseStationPairs(
  stations: readonly Station[],
  stationById: ReadonlyMap<string, Station>,
): Map<string, PhasePairAggregate> {
  const seenPairs = new Set<string>();
  const buckets = new Map<string, PhasePairAggregate>();

  for (const source of stations) {
    for (const exit of source.exits) {
      const target = stationById.get(exit.toStationId);
      if (target === undefined) continue; // Ignore internal routing steps (e.g. ticket.reconcile)
      if (source.id === target.id) continue; // Ignore self-loops
      if (source.phaseId === target.phaseId) continue; // Ignore intra-phase transitions

      const pairKey = `${source.id}->${target.id}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const unavailable =
        source.presence === 'blueprint-only' || target.presence === 'blueprint-only';
      const phaseKey = `${source.phaseId}->${target.phaseId}`;
      const existing = buckets.get(phaseKey);
      if (existing === undefined) {
        buckets.set(phaseKey, {
          from: source.phaseId,
          to: target.phaseId,
          stationPairs: 1,
          allUnavailable: unavailable,
        });
      } else {
        existing.stationPairs += 1;
        existing.allUnavailable = existing.allUnavailable && unavailable;
      }
    }
  }

  return buckets;
}

/**
 * Deterministic diagram arrow selector per `docs/simian-space.md` ("Which arrows appear"):
 * - Station focus: every distinct outgoing inter-phase destination from that station alone.
 * - Phase focus: every distinct outgoing inter-phase destination from all stations in that phase.
 * - Overview: consecutive directly-connected delivery pairs (never bridging gaps), plus for each
 *   side phase at most one entry from delivery and one return to delivery chosen independently
 *   by max distinct directed station pairs, breaking ties by earliest delivery phase.
 */
export function selectDiagramEdges(
  factory: Factory,
  options?: SelectDiagramEdgesOptions,
): DiagramEdge[] {
  const stationById = new Map<string, Station>();
  for (const station of factory.stations) {
    stationById.set(station.id, station);
  }

  const focusStationId = options?.focusStationId ?? null;
  if (focusStationId !== null) {
    const station = stationById.get(focusStationId);
    if (station === undefined) return [];
    const buckets = collectInterPhaseStationPairs([station], stationById);
    return [...buckets.values()].map((b) => ({
      from: b.from,
      to: b.to,
      stationPairs: b.stationPairs,
      subdued: b.allUnavailable,
      ...(isReviewReworkExit(b.from, b.to) ? { rework: true } : {}),
    }));
  }

  const focusPhaseId = options?.focusPhaseId ?? null;
  if (focusPhaseId !== null) {
    const phaseStations = factory.stations.filter((s) => s.phaseId === focusPhaseId);
    const buckets = collectInterPhaseStationPairs(phaseStations, stationById);
    return [...buckets.values()].map((b) => ({
      from: b.from,
      to: b.to,
      stationPairs: b.stationPairs,
      subdued: b.allUnavailable,
      ...(isReviewReworkExit(b.from, b.to) ? { rework: true } : {}),
    }));
  }

  const buckets = collectInterPhaseStationPairs(factory.stations, stationById);
  const phases = orderedDiagramPhases(factory);
  const deliveryPhases = phases.filter((p) => p.column === 'delivery');
  const sidePhases = phases.filter((p) => p.column !== 'delivery');

  const edges: DiagramEdge[] = [];

  // Rule 2: Consecutive delivery phases in workflow order; never bridge a gap.
  for (let i = 0; i < deliveryPhases.length - 1; i += 1) {
    const current = deliveryPhases[i];
    const next = deliveryPhases[i + 1];
    if (current === undefined || next === undefined) continue;
    const agg = buckets.get(`${current.id}->${next.id}`);
    if (agg !== undefined) {
      edges.push({
        from: agg.from,
        to: agg.to,
        stationPairs: agg.stationPairs,
        subdued: agg.allUnavailable,
      });
    }
  }

  // Rule 3: For each side phase, pick at most one entry from delivery and one return to delivery.
  for (const side of sidePhases) {
    let bestIn: PhasePairAggregate | null = null;
    let bestOut: PhasePairAggregate | null = null;

    for (const del of deliveryPhases) {
      const incoming = buckets.get(`${del.id}->${side.id}`);
      if (
        incoming !== undefined &&
        (bestIn === null || incoming.stationPairs > bestIn.stationPairs)
      ) {
        bestIn = incoming;
      }

      const outgoing = buckets.get(`${side.id}->${del.id}`);
      if (
        outgoing !== undefined &&
        (bestOut === null || outgoing.stationPairs > bestOut.stationPairs)
      ) {
        bestOut = outgoing;
      }
    }

    if (bestIn !== null) {
      edges.push({
        from: bestIn.from,
        to: bestIn.to,
        stationPairs: bestIn.stationPairs,
        subdued: bestIn.allUnavailable,
      });
    }
    if (bestOut !== null) {
      edges.push({
        from: bestOut.from,
        to: bestOut.to,
        stationPairs: bestOut.stationPairs,
        subdued: bestOut.allUnavailable,
      });
    }
  }

  return edges;
}

export type ResolvedExitTarget =
  | { kind: 'station'; station: Station }
  | { kind: 'unavailable'; station: Station }
  | { kind: 'routing-step'; targetId: string };

/**
 * Classifies a station's legal exit for the inspector:
 * - `'station'`: a concrete station present on this board (clickable navigation target).
 * - `'unavailable'`: a blueprint-only station absent on this board (non-clickable, labeled Unavailable).
 * - `'routing-step'`: an internal statechart step such as `ticket.reconcile` (non-clickable).
 */
export function resolveStationExitTarget(
  exit: Station['exits'][number],
  stationById: ReadonlyMap<string, Station>,
): ResolvedExitTarget {
  const target = stationById.get(exit.toStationId);
  if (target === undefined) {
    return { kind: 'routing-step', targetId: exit.toStationId };
  }
  if (target.presence === 'blueprint-only') {
    return { kind: 'unavailable', station: target };
  }
  return { kind: 'station', station: target };
}
