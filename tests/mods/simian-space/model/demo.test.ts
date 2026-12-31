import { describe, expect, it } from 'bun:test';
import {
  buildDemoSnapshot,
  summarizeBodies,
} from '../../../../src/mods/simian-space/model/demo.ts';
import { overviewCounts } from '../../../../src/mods/simian-space/model/factory/totals.ts';
import {
  cardIdentityKey,
  cardParentKey,
  cardRefKey,
  computeFamily,
} from '../../../../src/mods/simian-space/model/family.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { Body, Card, Factory } from '../../../../src/mods/simian-space/model/types.ts';

const NOW_MS = Date.UTC(2026, 11, 29, 22, 0, 0);

function getDemoFactory(factories: readonly Factory[]): Factory {
  expect(factories.map((f) => f.name)).toEqual([
    'Aurora Loom',
    'Ember Kiln',
    'Tidal Archive',
    'Zephyr Foundry',
    'Solstice Array',
  ]);
  const factory = factories[0];
  if (factory === undefined) {
    throw new Error('Expected demo snapshot to include a factory');
  }
  return factory;
}

describe('Simian Space demo snapshot integrity', () => {
  const snapshot = buildDemoSnapshot(NOW_MS);
  const index = indexSnapshot(snapshot);
  const factory = getDemoFactory(snapshot.factories);
  const factoryIndex = index.factoryIndexById.get(factory.id);
  it('five distinct boards keep decisions, cards, and freshness local', () => {
    expect(snapshot.factories.map(overviewCounts)).toEqual([
      { open: 43, review: 5, unknown: 0 },
      { open: 12, review: 0, unknown: 0 },
      { open: 24, review: 2, unknown: 0 },
      { open: 15, review: 1, unknown: 0 },
      { open: 9, review: 0, unknown: 0 },
    ]);
    expect(snapshot.factories.map((f) => f.staleError !== null)).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
    const cards = snapshot.factories.flatMap((f) => f.cards.map((c) => c.id));
    expect(new Set(cards).size).toBe(cards.length);
    for (const f of snapshot.factories) {
      const byId = index.factoryIndexById.get(f.id);
      for (const station of f.stations) {
        for (const id of station.cardIds)
          expect(byId?.cardById.get(id)?.stationId).toBe(station.id);
      }
    }
  });

  it('has valid bidirectional workstation references for every body and workstation', () => {
    for (const body of snapshot.bodies) {
      if (body.workstationId !== null) {
        const ws = index.workstationById.get(body.workstationId);
        expect(
          ws,
          `body ${body.id} references missing workstation ${body.workstationId}`,
        ).toBeDefined();
        if (ws !== undefined) {
          expect(
            ws.bodyIds.includes(body.id),
            `workstation ${ws.id} is missing body ${body.id} in bodyIds`,
          ).toBe(true);
        }
      }
    }

    for (const ws of snapshot.workstations) {
      for (const bodyId of ws.bodyIds) {
        const body = index.bodyById.get(bodyId);
        expect(body, `workstation ${ws.id} references missing body ${bodyId}`).toBeDefined();
        if (body !== undefined) {
          expect(
            body.workstationId,
            `body ${body.id} workstationId disagrees with workstation ${ws.id}`,
          ).toBe(ws.id);
        }
      }
    }
  });

  it('maintains bidirectional body <-> card round-trips for every assigned body and card', () => {
    const assignedBodies = snapshot.bodies.filter(
      (b) => b.cardNumber !== null || b.cardTitle !== null || b.factoryId !== null,
    );
    expect(assignedBodies.length).toBeGreaterThanOrEqual(5);

    for (const body of assignedBodies) {
      expect(body.cardNumber, `body ${body.id} missing cardNumber`).not.toBeNull();
      expect(body.cardTitle, `body ${body.id} missing cardTitle`).not.toBeNull();
      expect(body.factoryId, `body ${body.id} missing factoryId`).not.toBeNull();

      if (body.factoryId === null || body.cardKey === null) continue;
      const targetFactoryIndex = index.factoryIndexById.get(body.factoryId);
      expect(
        targetFactoryIndex,
        `body ${body.id} references missing factory ${body.factoryId}`,
      ).toBeDefined();
      if (targetFactoryIndex === undefined) continue;

      const card = targetFactoryIndex.cardByKey.get(body.cardKey);
      expect(card, `body ${body.id} references missing card ${body.cardKey}`).toBeDefined();
      if (card === undefined) continue;

      expect(
        card.bodyId,
        `card #${card.number} bodyId does not round-trip to body ${body.id}`,
      ).toBe(body.id);
      expect(
        body.cardTitle,
        `body ${body.id} cardTitle does not match card #${card.number} title`,
      ).toBe(card.title);
      expect(
        card.seatLabel,
        `card #${card.number} seatLabel does not match body ${body.id} label`,
      ).toBe(body.label);
    }

    const assignedCards = factory.cards.filter((c) => c.bodyId !== null);
    expect(assignedCards.length).toBe(assignedBodies.length);

    for (const card of assignedCards) {
      if (card.bodyId === null) continue;
      const body = index.bodyById.get(card.bodyId);
      expect(body, `card #${card.number} references missing body ${card.bodyId}`).toBeDefined();
      if (body === undefined) continue;

      expect(
        body.cardNumber,
        `body ${body.id} cardNumber does not round-trip to card #${card.number}`,
      ).toBe(card.number);
      expect(body.factoryId, `body ${body.id} factoryId does not match factory ${factory.id}`).toBe(
        factory.id,
      );
      expect(
        body.cardTitle,
        `body ${body.id} cardTitle does not match card #${card.number} title`,
      ).toBe(card.title);
    }
  });

  it('keeps timeline events consistent with bodies, systems, and card stations', () => {
    expect(factoryIndex).toBeDefined();
    if (factoryIndex === undefined) return;

    for (const event of snapshot.events) {
      if (event.bodyId !== null) {
        const body = index.bodyById.get(event.bodyId);
        expect(body, `event ${event.id} references missing body ${event.bodyId}`).toBeDefined();
        if (body !== undefined && event.cardNumber !== null && body.cardNumber !== null) {
          expect(
            event.cardNumber,
            `event ${event.id} cardNumber disagrees with body ${body.id} cardNumber`,
          ).toBe(body.cardNumber);
        }
      }

      if (event.systemId !== null) {
        expect(
          index.systemById.get(event.systemId),
          `event ${event.id} references missing system ${event.systemId}`,
        ).toBeDefined();
      }

      if (event.cardNumber !== null) {
        const key = cardRefKey(factory.repository, event.cardNumber);
        const card = key !== null ? factoryIndex.cardByKey.get(key) : undefined;
        expect(
          card,
          `event ${event.id} references missing card #${event.cardNumber}`,
        ).toBeDefined();
        if (card === undefined) continue;

        const numMatch = event.title.match(/#(\d+)/);
        if (numMatch?.[1] !== undefined) {
          expect(
            Number(numMatch[1]),
            `event ${event.id} title issue number disagrees with event.cardNumber`,
          ).toBe(event.cardNumber);
        }

        const transitionMatch = event.title.match(/->\s*(.+)$/);
        if (transitionMatch?.[1] !== undefined) {
          const expectedStationLabel = transitionMatch[1].trim();
          const actualStation =
            card.stationId !== null ? factoryIndex.stationById.get(card.stationId) : undefined;
          expect(
            actualStation?.label,
            `event ${event.id} claims card #${card.number} moved to "${expectedStationLabel}", but card is in "${actualStation?.label ?? 'unclassified'}"`,
          ).toBe(expectedStationLabel);
        }
      }
    }
  });

  it('enforces parent-child integrity (every isParent card has children, and links agree)', () => {
    expect(factoryIndex).toBeDefined();
    if (factoryIndex === undefined) return;

    const parents: Card[] = [];
    for (const card of factory.cards) {
      if (card.isParent) {
        parents.push(card);
        expect(
          card.childKeys.length,
          `card #${card.number} is marked isParent=true but has 0 children`,
        ).toBeGreaterThan(0);
        if (card.childrenReported !== null) {
          expect(card.childrenReported).toBe(card.childKeys.length);
        }
        for (const childKey of card.childKeys) {
          const child = factoryIndex.cardByKey.get(childKey);
          expect(
            child,
            `parent #${card.number} references missing child ${childKey}`,
          ).toBeDefined();
          if (child !== undefined) {
            expect(cardParentKey(child)).toBe(cardIdentityKey(card));
          }
        }
      } else {
        expect(card.childKeys.length).toBe(0);
      }

      const parentKey = cardParentKey(card);
      if (parentKey !== null) {
        const parent = factoryIndex.cardByKey.get(parentKey);
        expect(
          parent,
          `child #${card.number} references missing parent ${parentKey}`,
        ).toBeDefined();
        if (parent !== undefined) {
          expect(parent.isParent).toBe(true);
          const selfKey = cardIdentityKey(card);
          expect(selfKey).not.toBeNull();
          if (selfKey !== null) {
            expect(parent.childKeys.includes(selfKey)).toBe(true);
          }
        }
      }
    }

    expect(parents.map((p) => p.number)).toEqual([101]);
  });

  it('derives every system and machine count accurately via summarizeBodies', () => {
    expect(summarizeBodies([])).toEqual({
      total: 0,
      working: 0,
      attention: 0,
      moons: 0,
    });
    const sampleBase = snapshot.bodies[0];
    if (sampleBase) {
      const synthetic: Body[] = [
        { ...sampleBase, id: 'b1', status: 'working', role: 'planet' },
        { ...sampleBase, id: 'b2', status: 'blocked', role: 'planet' },
        { ...sampleBase, id: 'b3', status: 'working', role: 'moon' },
        { ...sampleBase, id: 'b4', status: 'blocked', role: 'moon' },
        { ...sampleBase, id: 'b5', status: 'error', role: 'planet' },
        { ...sampleBase, id: 'b6', status: 'done', role: 'planet' },
        { ...sampleBase, id: 'b7', status: 'idle', role: 'moon' },
      ];
      expect(summarizeBodies(synthetic)).toEqual({
        total: 7,
        working: 2,
        attention: 2,
        moons: 3,
      });
    }
    const connByMachine = new Map(snapshot.machines.map((m) => [m.id, m.connection]));

    for (const system of snapshot.systems) {
      const systemBodies = snapshot.bodies.filter((b) => b.systemId === system.id);
      const summary = summarizeBodies(systemBodies);
      const expectedPlanetIds = systemBodies.filter((b) => b.role === 'planet').map((b) => b.id);
      const expectedLiveWorking = systemBodies.filter(
        (b) => b.status === 'working' && connByMachine.get(b.machineId) !== 'unavailable',
      ).length;
      const expectedLastKnownWorking = systemBodies.filter(
        (b) => b.status === 'working' && connByMachine.get(b.machineId) === 'unavailable',
      ).length;
      const expectedUnavailableAttention = systemBodies.filter(
        (b) => b.status === 'blocked' && connByMachine.get(b.machineId) === 'unavailable',
      ).length;

      expect(system.liveWorkingCount, `system ${system.id} liveWorkingCount`).toBe(
        expectedLiveWorking,
      );
      expect(system.lastKnownWorkingCount, `system ${system.id} lastKnownWorkingCount`).toBe(
        expectedLastKnownWorking,
      );
      expect(
        system.unavailableAttentionCount,
        `system ${system.id} unavailableAttentionCount`,
      ).toBe(expectedUnavailableAttention);
      expect(system.attentionCount, `system ${system.id} attentionCount`).toBe(summary.attention);
      expect(system.moonCount, `system ${system.id} moonCount`).toBe(summary.moons);
      expect(system.planetIds, `system ${system.id} planetIds`).toEqual(expectedPlanetIds);
    }

    for (const machine of snapshot.machines) {
      const machineBodies = snapshot.bodies.filter((b) => b.machineId === machine.id);
      const summary = summarizeBodies(machineBodies);
      const expectedSystemIds = snapshot.systems
        .filter((s) => s.machineId === machine.id)
        .map((s) => s.id);
      const unavailable = machine.connection === 'unavailable';

      expect(machine.liveWorkingCount, `machine ${machine.id} liveWorkingCount`).toBe(
        unavailable ? 0 : summary.working,
      );
      expect(machine.lastKnownWorkingCount, `machine ${machine.id} lastKnownWorkingCount`).toBe(
        unavailable ? summary.working : 0,
      );
      expect(machine.attentionCount, `machine ${machine.id} attentionCount`).toBe(
        summary.attention,
      );
      expect(machine.totalAgents, `machine ${machine.id} totalAgents`).toBe(summary.total);
      expect(machine.systemIds, `machine ${machine.id} systemIds`).toEqual(expectedSystemIds);
    }
  });

  it('assigns exact station roles and decision counts without counting Parked', () => {
    expect(factoryIndex).toBeDefined();
    if (factoryIndex === undefined) return;

    const parked = factoryIndex.stationById.get('P1');
    const needsDecision = factoryIndex.stationById.get('H1');
    const needsHuman = factoryIndex.stationById.get('H2');
    const carveDlq = factoryIndex.stationById.get('Q1');
    const landingDlq = factoryIndex.stationById.get('Q2');
    const merged = factoryIndex.stationById.get('T1');
    const closedNoCode = factoryIndex.stationById.get('T2');

    expect(parked?.role).toBe('parked');
    expect(needsDecision?.role).toBe('decision');
    expect(needsHuman?.role).toBe('decision');
    expect(carveDlq?.role).toBe('dlq');
    expect(landingDlq?.role).toBe('dlq');
    expect(merged?.role).toBe('done');
    expect(closedNoCode?.role).toBe('done');

    const decisionStationIds = new Set(
      factory.stations.filter((s) => s.role === 'decision').map((s) => s.id),
    );
    const derivedDecisions = factory.cards.filter(
      (c) => c.stationId !== null && decisionStationIds.has(c.stationId),
    ).length;

    expect(derivedDecisions).toBe(5);
    expect(factory.decisionCount).toBe(5);
    expect(factory.discrepancyCount).toBe(
      factory.cards.filter((c) => c.discrepancy !== null).length,
    );
    expect(factory.discrepancyCount).toBe(2);
  });

  it('reproduces Walkthrough B exact 100-card counts, reconciliation, and epic #101 family', () => {
    expect(factoryIndex).toBeDefined();
    if (factoryIndex === undefined) return;

    expect(factory.cards.length).toBe(100);

    const placedCards = factory.cards.filter((c) => c.stationId !== null);
    const unclassifiedCards = factory.cards.filter((c) => c.stationId === null);
    expect(placedCards.length).toBe(98);
    expect(unclassifiedCards.length).toBe(2);
    expect(factory.unclassifiedCardIds).toEqual(unclassifiedCards.map((c) => c.id));

    const expectedCounts: Record<string, number> = {
      A1: 8,
      B1: 6,
      C1: 1,
      C5: 4,
      D1: 0,
      E1: 0,
      E3: 0,
      F1: 2,
      F3: 1,
      W1: 5,
      W2: 2,
      Q1: 1,
      Q2: 1,
      H1: 3,
      H2: 2,
      P1: 7,
      T1: 40,
      T2: 15,
    };

    for (const [stationId, expectedCount] of Object.entries(expectedCounts)) {
      const station = factoryIndex.stationById.get(stationId);
      expect(station, `missing station ${stationId}`).toBeDefined();
      expect(station?.cardIds.length, `station ${stationId} count`).toBe(expectedCount);
    }

    expect(factoryIndex.stationById.get('E3')?.presence).toBe('blueprint-only');

    const closedCards = factory.cards.filter((c) => c.trackerState === 'closed');
    const doneClosedCards = closedCards.filter((c) => c.stationId === 'T1' || c.stationId === 'T2');
    const parkedClosedDiscrepancies = closedCards.filter(
      (c) => c.stationId === 'P1' && c.discrepancy !== null,
    );
    expect(closedCards.length).toBe(57);
    expect(doneClosedCards.length).toBe(55);
    expect(parkedClosedDiscrepancies.length).toBe(2);

    const family = computeFamily(factory, `${factory.repository}#101`);
    expect(family.parentStationId).toBe('C5');
    expect(family.childIssueIds.length).toBe(10);

    const byId = new Map(family.byStation.map((entry) => [entry.stationId, entry]));
    expect(byId.size).toBe(4);
    expect(byId.get('C5')).toMatchObject({
      containsParent: true,
      highlighted: 0,
      total: 4,
    });
    expect(byId.get('A1')).toMatchObject({
      containsParent: false,
      highlighted: 4,
      total: 8,
    });
    expect(byId.get('B1')).toMatchObject({
      containsParent: false,
      highlighted: 5,
      total: 6,
    });
    expect(byId.get('P1')).toMatchObject({
      containsParent: false,
      highlighted: 1,
      total: 7,
    });
  });

  it('maintains full graph integrity across bodies, moons, exchanges, attentionQueue, stations, and phases', () => {
    expect(factoryIndex).toBeDefined();
    if (factoryIndex === undefined) return;

    for (const body of snapshot.bodies) {
      expect(index.machineById.get(body.machineId)).toBeDefined();
      const system = index.systemById.get(body.systemId);
      expect(system).toBeDefined();
      expect(system?.machineId).toBe(body.machineId);

      if (body.parentId !== null) {
        expect(body.role).toBe('moon');
        const parent = index.bodyById.get(body.parentId);
        expect(parent, `body ${body.id} parent ${body.parentId} missing`).toBeDefined();
        expect(parent?.role).toBe('planet');
        expect(parent?.moonIds.includes(body.id)).toBe(true);
      } else {
        expect(body.role).toBe('planet');
      }

      for (const moonId of body.moonIds) {
        const moon = index.bodyById.get(moonId);
        expect(moon, `body ${body.id} moon ${moonId} missing`).toBeDefined();
        expect(moon?.role).toBe('moon');
        expect(moon?.parentId).toBe(body.id);
      }
    }

    for (const exchange of snapshot.exchanges) {
      expect(index.bodyById.get(exchange.fromId)).toBeDefined();
      expect(index.bodyById.get(exchange.toId)).toBeDefined();
      expect(index.systemById.get(exchange.systemId)).toBeDefined();
    }

    for (const item of snapshot.attentionQueue) {
      const body = index.bodyById.get(item.bodyId);
      expect(
        body,
        `attentionQueue item ${item.id} references missing body ${item.bodyId}`,
      ).toBeDefined();
      expect(index.machineById.get(item.machineId)).toBeDefined();
      expect(index.systemById.get(item.systemId)).toBeDefined();
      if (body !== undefined) {
        expect(item.machineId).toBe(body.machineId);
        expect(item.systemId).toBe(body.systemId);
      }
    }

    const phaseById = new Map(factory.phases.map((p) => [p.id, p]));
    for (const phase of factory.phases) {
      for (const stationId of phase.stationIds) {
        const station = factoryIndex.stationById.get(stationId);
        expect(station, `phase ${phase.id} references missing station ${stationId}`).toBeDefined();
        expect(station?.phaseId).toBe(phase.id);
      }
    }

    for (const station of factory.stations) {
      const phase = phaseById.get(station.phaseId);
      expect(
        phase,
        `station ${station.id} references missing phase ${station.phaseId}`,
      ).toBeDefined();
      expect(phase?.stationIds.includes(station.id)).toBe(true);

      for (const exit of station.exits) {
        expect(
          factoryIndex.stationById.get(exit.toStationId),
          `station ${station.id} exit references missing station ${exit.toStationId}`,
        ).toBeDefined();
      }

      const expectedCardIds = factory.cards
        .filter((c) => c.stationId === station.id)
        .map((c) => c.id);
      expect(station.cardIds).toEqual(expectedCardIds);
    }
  });

  it('uses unknown sizeBand (88px) for undisclosed parameter counts while preserving "undisclosed" text', () => {
    const demo = buildDemoSnapshot(NOW_MS);
    const undisclosedBodies = demo.bodies.filter((b) => b.modelSizeLabel === 'undisclosed');
    expect(undisclosedBodies.length).toBeGreaterThanOrEqual(3);
    for (const body of undisclosedBodies) {
      expect(body.modelSizeLabel).toBe('undisclosed');
      expect(body.sizeBand, `sizeBand for ${body.label}`).toBe('unknown');
    }
  });
});
