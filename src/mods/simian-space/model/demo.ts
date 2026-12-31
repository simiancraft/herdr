import { buildSatelliteFactory, buildSynthetic100Factory } from './demo/factory-data.ts';
import {
  buildDemoAttentionQueue,
  buildDemoBodies,
  buildDemoEvents,
  buildDemoExchanges,
  buildDemoMachineSpecs,
  buildDemoWorkstations,
  DEMO_SYSTEM_SPECS,
  type DemoMachineSpec,
} from './demo/fleet-data.ts';
import { cardIdentityKey } from './family.ts';
import { resolvePlacedMachineId } from './live/draft.ts';
import type { Body, Card, Machine, SimianSpaceSnapshot, System } from './types.ts';

interface BodySummary {
  total: number;
  working: number;
  attention: number;
  moons: number;
}

/** Single-pass counter used to derive demo system and machine totals. */
export function summarizeBodies(bodies: readonly Body[]): BodySummary {
  let working = 0;
  let attention = 0;
  let moons = 0;
  for (const body of bodies) {
    if (body.status === 'working') working += 1;
    if (body.status === 'blocked') attention += 1;
    if (body.role === 'moon') moons += 1;
  }
  return {
    total: bodies.length,
    working,
    attention,
    moons,
  };
}

/**
 * Private-free synthetic dataset for `props.demo` and preview screenshots.
 * Exercises a blocked moon, hot/full/stuck distinction, an unavailable machine,
 * and a 100-card synthetic factory with a 10-child epic family and reconciliation.
 */
export function buildDemoSnapshot(nowMs: number): SimianSpaceSnapshot {
  const { factory, epicCard, schemaCheckCard, designerCard, reviewerCard, landingCard } =
    buildSynthetic100Factory(nowMs);
  const { planetArch, moonSchema, planetDesign, planetReview, planetForge, bodies } =
    buildDemoBodies(nowMs, landingCard);

  wireBodyCardAssignments(factory.id, [
    [planetArch, epicCard],
    [moonSchema, schemaCheckCard],
    [planetDesign, designerCard],
    [planetReview, reviewerCard],
    [planetForge, landingCard],
  ]);
  attachPlanetMoonIds(bodies);

  const machineSpecs = buildDemoMachineSpecs(nowMs);
  const systems = buildDemoSystems(bodies, machineSpecs);
  assignRootAndPlacedMachines(bodies, systems);
  const machines = buildDemoMachines(bodies, systems, machineSpecs);

  return {
    mode: 'demo',
    usage: 'on',
    capturedAtMs: nowMs,
    machines,
    systems,
    bodies,
    exchanges: buildDemoExchanges(nowMs),
    workstations: buildDemoWorkstations(bodies),
    attentionQueue: buildDemoAttentionQueue(nowMs, moonSchema),
    factories: [
      {
        ...factory,
        demoHistory: {
          merged: [2, 4, 2, 6, 4, 8, 3, 5, 7, 10, 4, 6, 9, 7],
          closed: [3, 5, 4, 4, 8, 5, 8, 7, 10, 9, 12, 6, 10, 8],
        },
      },
      {
        ...buildSatelliteFactory(nowMs, 'ember'),
        demoHistory: {
          merged: [1, 0, 3, 1, 2, 4, 3, 1, 0, 2, 1, 0, 2, 1],
          closed: [2, 4, 2, 1, 5, 3, 5, 2, 4, 3, 4, 3, 1, 3],
        },
      },
      buildSatelliteFactory(nowMs, 'tidal'),
      {
        ...buildSatelliteFactory(nowMs, 'zephyr'),
        demoHistory: {
          merged: [3, 2, 4, 5, 3, 6, 4, 5, 3, 7, 6, 5, 8, 6],
          closed: [4, 3, 5, 4, 6, 5, 6, 4, 5, 8, 7, 6, 7, 5],
        },
      },
      {
        ...buildSatelliteFactory(nowMs, 'solstice'),
        demoHistory: {
          merged: [1, 2, 1, 2, 3, 2, 1, 3, 4, 2, 3, 4, 2, 3],
          closed: [1, 3, 2, 2, 4, 3, 2, 3, 5, 3, 4, 3, 3, 4],
        },
      },
    ],
    events: buildDemoEvents(nowMs, {
      planetDesign,
      planetReview,
      moonSchema,
      planetForge,
      designerCard,
      reviewerCard,
      schemaCheckCard,
      landingCard,
    }),
  };
}

function wireBodyCardAssignments(factoryId: string, assignments: readonly [Body, Card][]): void {
  for (const [body, card] of assignments) {
    body.cardKey = cardIdentityKey(card);
    body.cardNumber = card.number;
    body.cardTitle = card.title;
    body.factoryId = factoryId;
    card.bodyId = body.id;
    card.seatLabel = body.label;
    card.worktreePath = body.cwd;
  }
}

function attachPlanetMoonIds(bodies: readonly Body[]): void {
  for (const body of bodies) {
    if (body.role === 'planet') {
      body.moonIds = bodies
        .filter((candidate) => candidate.parentId === body.id)
        .map((moon) => moon.id);
    }
  }
}

function buildDemoSystems(
  bodies: readonly Body[],
  machineSpecs: readonly DemoMachineSpec[],
): System[] {
  const connectionByMachineId = new Map(machineSpecs.map((spec) => [spec.id, spec.connection]));
  return DEMO_SYSTEM_SPECS.map((spec) => {
    const systemBodies = bodies.filter((body) => body.systemId === spec.id);
    const summary = summarizeBodies(systemBodies);
    let liveWorkingCount = 0;
    let lastKnownWorkingCount = 0;
    let unavailableAttentionCount = 0;
    for (const body of systemBodies) {
      const hostUnavailable = connectionByMachineId.get(body.machineId) === 'unavailable';
      if (body.status === 'working') {
        if (hostUnavailable) lastKnownWorkingCount += 1;
        else liveWorkingCount += 1;
      }
      if (body.status === 'blocked' && hostUnavailable) {
        unavailableAttentionCount += 1;
      }
    }
    return {
      ...spec,
      planetIds: systemBodies.filter((body) => body.role === 'planet').map((body) => body.id),
      moonCount: summary.moons,
      liveWorkingCount,
      lastKnownWorkingCount,
      attentionCount: summary.attention,
      unavailableAttentionCount,
    };
  });
}

function assignRootAndPlacedMachines(bodies: readonly Body[], systems: readonly System[]): void {
  const systemMachineIdBySystemId = new Map(systems.map((sys) => [sys.id, sys.machineId]));
  const bodyById = new Map(bodies.map((body) => [body.id, body]));
  for (const body of bodies) {
    let rootPlanet = body;
    while (rootPlanet.role === 'moon' && rootPlanet.parentId !== null) {
      const parent = bodyById.get(rootPlanet.parentId);
      if (parent === undefined || parent === rootPlanet) break;
      rootPlanet = parent;
    }
    body.rootPlanetId = rootPlanet.id;
    body.placedMachineId = resolvePlacedMachineId(
      body.systemId,
      rootPlanet.machineId,
      systemMachineIdBySystemId,
    );
  }
}

function buildDemoMachines(
  bodies: readonly Body[],
  systems: readonly System[],
  machineSpecs: readonly DemoMachineSpec[],
): Machine[] {
  return machineSpecs.map((spec) => {
    const machineBodies = bodies.filter((body) => body.machineId === spec.id);
    const summary = summarizeBodies(machineBodies);
    const unavailable = spec.connection === 'unavailable';
    return {
      ...spec,
      systemIds: systems.filter((sys) => sys.machineId === spec.id).map((sys) => sys.id),
      liveWorkingCount: unavailable ? 0 : summary.working,
      lastKnownWorkingCount: unavailable ? summary.working : 0,
      attentionCount: summary.attention,
      totalAgents: summary.total,
    };
  });
}
