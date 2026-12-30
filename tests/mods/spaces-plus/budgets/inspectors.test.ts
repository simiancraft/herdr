/**
 * Render budget ledger for all right-hand inspector panels.
 * See `harness.ts` for ledger and ceiling policy (ceilings are raised only by architect decision).
 */

import {
  type BudgetRow,
  demoFixture,
  LIST_VIEWPORT,
  LIVE_NOW_MS,
  linkedCardFixture,
  liveFleet,
  missingMetrics,
  registerBudgetSuite,
  remoteHelperFleet,
  renderInspectorScene,
  scaledLists,
} from './harness.ts';

const demoFac0 = demoFixture.snapshot.factories[0];
const demoCard0 = demoFac0?.cards[0];
const liveMach0 = liveFleet.snapshot.machines[0];
const liveSys0 = liveFleet.snapshot.systems[0];
const livePlanet0 = liveSys0?.planetIds[0];
const liveMoon0 = liveFleet.snapshot.bodies.find((b) => b.role === 'moon' && b.parentId !== null);
const remoteMach = remoteHelperFleet.snapshot.machines.find((m) => m.id === 'machine:node-b');
const scaledEvent0 = scaledLists.snapshot.events[0];
if (
  !(
    demoFac0 &&
    demoCard0 &&
    liveMach0 &&
    liveSys0 &&
    livePlanet0 &&
    liveMoon0 &&
    remoteMach &&
    scaledEvent0
  )
) {
  throw new Error('Budget inspector fixtures missing expected baseline items');
}

const INSPECTOR_BUDGETS: readonly BudgetRow[] = [
  {
    name: 'Station inspector lane (172 cards)',
    scene:
      '172 synthetic cards in one station lane (40 discrepancies), virtualized 760px + 2 overscan',
    measuredElements: 166,
    ceilingElements: 183,
    measuredHostCalls: 1048,
    ceilingHostCalls: 1153,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderInspectorScene(scaledLists, {
        kind: 'station',
        factoryId: scaledLists.factory.id,
        stationId: scaledLists.bigStationId,
      }),
  },
  {
    name: 'Station inspector lane with missing metrics (172 cards)',
    scene: '172 synthetic cards in station with partial metrics so Not reported line renders',
    measuredElements: 161,
    ceilingElements: 178,
    measuredHostCalls: 1016,
    ceilingHostCalls: 1118,
    virtualViewport: LIST_VIEWPORT,
    render: () =>
      renderInspectorScene(missingMetrics, {
        kind: 'station',
        factoryId: missingMetrics.factory.id,
        stationId: scaledLists.bigStationId,
      }),
  },
  {
    name: 'Needs you inspector (30 queued requests)',
    scene: '30 blocked synthetic agents in Needs you inspector (default top 12 shown + Show all)',
    measuredElements: 167,
    ceilingElements: 184,
    measuredHostCalls: 1367,
    ceilingHostCalls: 1465,
    virtualViewport: null,
    render: () => renderInspectorScene(scaledLists, { kind: 'attention' }),
  },
  {
    name: 'Agent inspector (blocked planet with 3 moons)',
    scene: 'Live fleet Space 0 root planet with 3 helper moons, request, cwd, and actions',
    measuredElements: 65,
    ceilingElements: 72,
    measuredHostCalls: 478,
    ceilingHostCalls: 520,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(
        liveFleet,
        { kind: 'body', bodyId: livePlanet0 },
        { mode: 'live', nowMs: LIVE_NOW_MS },
      ),
  },
  {
    name: 'Agent inspector (moon with parent link)',
    scene: 'Live fleet Space 0 helper moon drawing the parent planet link (insp-parent-link)',
    measuredElements: 50,
    ceilingElements: 55,
    measuredHostCalls: 354,
    ceilingHostCalls: 390,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(
        liveFleet,
        { kind: 'body', bodyId: liveMoon0.id },
        { mode: 'live', nowMs: LIVE_NOW_MS },
      ),
  },
  {
    name: 'Machine inspector (local machine with 3 systems)',
    scene: 'Live fleet local machine listing its 3 systems, live working count, and needs-you row',
    measuredElements: 43,
    ceilingElements: 48,
    measuredHostCalls: 253,
    ceilingHostCalls: 279,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(
        liveFleet,
        { kind: 'machine', machineId: liveMach0.id },
        { mode: 'live', nowMs: LIVE_NOW_MS },
      ),
  },
  {
    name: 'Machine inspector (remote host with hosted-elsewhere helper row)',
    scene: 'Remote machine hosting a helper moon placed under a local planet (insp-m-remote-*)',
    measuredElements: 45,
    ceilingElements: 50,
    measuredHostCalls: 268,
    ceilingHostCalls: 295,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(
        remoteHelperFleet,
        { kind: 'machine', machineId: remoteMach.id },
        { mode: 'live', nowMs: LIVE_NOW_MS },
      ),
  },
  {
    name: 'System inspector (Space 0 with 3 planets + moons)',
    scene:
      'Live fleet Space 0 listing its folder, branch, needs-you row, and 3 planets with helper counts',
    measuredElements: 48,
    ceilingElements: 50,
    measuredHostCalls: 315,
    ceilingHostCalls: 327,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(
        liveFleet,
        { kind: 'system', systemId: liveSys0.id },
        { mode: 'live', nowMs: LIVE_NOW_MS },
      ),
  },
  {
    name: 'Card inspector (Demo issue card)',
    scene: 'Demo Factory card with station, repository, worktree, parent/child & evidence metadata',
    measuredElements: 54,
    ceilingElements: 57,
    measuredHostCalls: 344,
    ceilingHostCalls: 351,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(demoFixture, {
        kind: 'card',
        factoryId: demoFac0.id,
        cardId: demoCard0.id,
        fromStationId: demoCard0.stationId,
      }),
  },
  {
    name: 'Card inspector (card with parent link and blocker row)',
    scene: 'Factory card drawing issue-parent-btn and issue-blocker-0 rows',
    measuredElements: 67,
    ceilingElements: 71,
    measuredHostCalls: 424,
    ceilingHostCalls: 443,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(linkedCardFixture, {
        kind: 'card',
        factoryId: linkedCardFixture.factoryId,
        cardId: linkedCardFixture.cardId,
        fromStationId: linkedCardFixture.stationId,
      }),
  },
  {
    name: 'Decisions inspector (Demo factory decisions)',
    scene: 'Demo Factory Decisions panel listing cards across decision stations',
    measuredElements: 24,
    ceilingElements: 27,
    measuredHostCalls: 148,
    ceilingHostCalls: 163,
    virtualViewport: null,
    render: () =>
      renderInspectorScene(demoFixture, {
        kind: 'decisions',
        factoryId: demoFac0.id,
      }),
  },
  {
    name: 'Event inspector (reported event)',
    scene: 'Synthetic attention event linked to a body and system',
    measuredElements: 21,
    ceilingElements: 24,
    measuredHostCalls: 128,
    ceilingHostCalls: 141,
    virtualViewport: null,
    render: () => renderInspectorScene(scaledLists, { kind: 'event', eventId: scaledEvent0.id }),
  },
];

registerBudgetSuite('render budgets: inspectors', INSPECTOR_BUDGETS);
