/**
 * Render budget ledger for Universe views, Demo dock (`ui/demo/*`), and stand-in metering pins.
 * See `harness.ts` for ledger and ceiling policy (ceilings are raised only by architect decision).
 */

import { describe, expect, test } from 'bun:test';
import { herdrMock, measureRender, resetHerdrMock } from '../kit-standin.ts';
import {
  type BudgetRow,
  type ChainableNode,
  demoFixture,
  div,
  LIST_NOW_MS,
  liveContextFleet,
  liveFleet,
  noop,
  registerBudgetSuite,
  renderInspectorScene,
  renderLiveWorkspace,
  renderUniverseCanvas,
  t,
  UNIVERSE_HANDLERS,
  v_flex,
  v_virtual_list,
} from './harness.ts';

const demoSys0 = demoFixture.snapshot.systems[0];
const demoEx0 = demoFixture.snapshot.exchanges[0];
const demoWs0 = demoFixture.snapshot.workstations[0];
const liveMoon0 = liveFleet.snapshot.bodies.find((b) => b.role === 'moon' && b.parentId !== null);
if (!(demoSys0 && demoEx0 && demoWs0 && liveMoon0)) {
  throw new Error('Demo or live fixture missing expected system, exchange, workstation, or moon');
}

const UNIVERSE_BUDGETS: readonly BudgetRow[] = [
  {
    name: 'Live narrow Universe workspace (870x535)',
    scene:
      '4 machines, 12 systems, 48 agents (36 planets + 12 moons), full shell + Universe canvas',
    measuredElements: 246,
    ceilingElements: 271,
    measuredHostCalls: 1569,
    ceilingHostCalls: 1726,
    virtualViewport: null,
    render: () => renderLiveWorkspace('all', null),
  },
  {
    name: 'Live narrow Galaxy workspace (870x535)',
    scene: 'Local machine zoomed to system cards (system-card-*), full shell + Galaxy canvas',
    measuredElements: 190,
    ceilingElements: 209,
    measuredHostCalls: 1125,
    ceilingHostCalls: 1241,
    virtualViewport: null,
    render: () => renderLiveWorkspace('galaxy', null),
  },
  {
    name: 'Live narrow System workspace (870x535)',
    scene: '4 machines, 12 systems, 48 agents, full shell + System canvas on Space 0',
    measuredElements: 171,
    ceilingElements: 189,
    measuredHostCalls: 1230,
    ceilingHostCalls: 1344,
    virtualViewport: null,
    render: () => renderLiveWorkspace('system', liveFleet.snapshot.systems[0]?.id ?? null),
  },
  {
    name: 'System workspace under Context scan (870x535)',
    scene: 'Space 0 planets reporting contextUsed/contextCapacity under Context scan',
    measuredElements: 201,
    ceilingElements: 222,
    measuredHostCalls: 1358,
    ceilingHostCalls: 1484,
    virtualViewport: null,
    render: () =>
      renderLiveWorkspace('system', liveContextFleet.snapshot.systems[0]?.id ?? null, {
        fleet: liveContextFleet,
        scan: 'context',
        mode: 'demo',
      }),
  },
  {
    name: 'Zoomed Planet workspace (870x535)',
    scene: 'Space 0 first planet zoomed with orbiting moons + planet-scale left rail card',
    measuredElements: 123,
    ceilingElements: 136,
    measuredHostCalls: 919,
    ceilingHostCalls: 1011,
    virtualViewport: null,
    render: () =>
      renderLiveWorkspace('planet', liveFleet.snapshot.systems[0]?.id ?? null, {
        planetId: liveFleet.snapshot.systems[0]?.planetIds[0] ?? null,
      }),
  },
  {
    name: 'Zoomed Moon workspace (870x535, jump to parent)',
    scene: 'Space 0 helper moon zoomed drawing the jump-parent-planet control',
    measuredElements: 103,
    ceilingElements: 114,
    measuredHostCalls: 743,
    ceilingHostCalls: 818,
    virtualViewport: null,
    render: () =>
      renderLiveWorkspace('planet', liveFleet.snapshot.systems[0]?.id ?? null, {
        planetId: liveMoon0.id,
      }),
  },
  {
    name: 'Demo dock open (System dock + Exchange & Workstation inspectors)',
    scene: 'Demo System canvas with dock & shuttles plus Exchange and Workstation inspectors',
    measuredElements: 245,
    ceilingElements: 270,
    measuredHostCalls: 1443,
    ceilingHostCalls: 1578,
    virtualViewport: null,
    render: () =>
      v_flex()
        .child(
          renderUniverseCanvas({
            canvasWidth: 1280,
            canvasHeight: 874,
            expandedLists: new Set(),
            t,
            snapshot: demoFixture.snapshot,
            index: demoFixture.index,
            scale: 'system',
            scan: 'communication',
            machineId: demoSys0.machineId,
            systemId: demoSys0.id,
            planetId: null,
            selection: { kind: 'none' },
            reducedMotion: false,
            preferDirectoriesWhenEmpty: false,
            nowMs: LIST_NOW_MS,
            handlers: UNIVERSE_HANDLERS,
          }),
        )
        .child(renderInspectorScene(demoFixture, { kind: 'exchange', exchangeId: demoEx0.id }))
        .child(
          renderInspectorScene(demoFixture, { kind: 'workstation', workstationId: demoWs0.id }),
        ),
  },
];

describe('kit stand-in render metering', () => {
  test('counts every proxy method call including early-return handlers as host calls', () => {
    const measured = measureRender(() =>
      div()
        .id('root')
        .absolute()
        .tooltip('tip')
        .on_click(noop)
        .on_scroll_wheel(noop)
        .when(true, (el: ChainableNode) => el.child(div().id('nested').child('hi')))
        .when_some('val', (el: ChainableNode) => el.children([div()])),
    );
    expect(measured.elements).toBe(3);
    expect(measured.hostCalls).toBe(11);
  });

  test('v_virtual_list renders only viewport + overscan rows when virtualViewport is set', () => {
    let renderedCount = 0;
    const bounded = measureRender(
      () =>
        v_virtual_list(
          'vl-bounded',
          100,
          50,
          (i) => `k-${i}`,
          (range) => {
            renderedCount = range.end - range.start;
            return Array.from({ length: renderedCount }, () => div());
          },
        ),
      { virtualViewport: { height: 200, overscan: 2 } },
    );
    expect(renderedCount).toBe(6);
    expect(bounded.elements).toBe(7);

    let defaultCount = 0;
    measureRender(() =>
      v_virtual_list(
        'vl-default',
        100,
        50,
        (i) => `k-${i}`,
        (range) => {
          defaultCount = range.end - range.start;
          return [];
        },
      ),
    );
    expect(defaultCount).toBe(50);
  });

  test('measureRender isolates globalThis.window.paint_path and herdrMock, then restores both', () => {
    const g = globalThis as Record<string, unknown>;
    const foreignWindow = { paint_path: () => ({ kind: 'foreign' }) };
    const prevWindow = g.window;
    g.window = foreignWindow;
    const customTheme = () => ({ working: '#112233' });
    herdrMock.theme = customTheme;
    try {
      let themeInside: Record<string, string> = {};
      const measured = measureRender(() => {
        themeInside = herdrMock.theme();
        return (g.window as { paint_path: (p: unknown, c: string) => unknown }).paint_path(
          {},
          '#fff',
        );
      });
      // Must count paint_path against THIS stand-in even when a foreign window was installed earlier
      expect(measured.elements).toBe(1);
      expect(measured.hostCalls).toBe(1);
      expect(themeInside).toEqual({});
      // Previous window and herdrMock must be restored after measureRender exits
      expect(g.window).toBe(foreignWindow);
      expect(herdrMock.theme).toBe(customTheme);
    } finally {
      g.window = prevWindow;
      resetHerdrMock();
    }
  });
});

registerBudgetSuite('render budgets: universe & demo', UNIVERSE_BUDGETS);
