import { afterEach, describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type { NavAction } from '../../../../src/mods/simian-space/model/nav/state.ts';
import type { SnapshotIndex } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { importMod, installKitStandin, makeFakeContext, resetHerdrMock } from '../kit-standin.ts';

await installKitStandin();

const { PointerClickTracker } = await importMod<{
  PointerClickTracker: new () => {
    resetSuppression: () => void;
    clearOnNavAction: (actionType: NavAction['type']) => void;
    guardClick: <Args extends unknown[]>(fn: (...args: Args) => void) => (...args: Args) => void;
    handleRootMouseDown: (
      event: { position: { x: number; y: number } },
      cx: unknown,
      onPointerDown: () => boolean,
      getIndex: () => SnapshotIndex,
      dispatch: (action: NavAction, cx: unknown) => void,
    ) => void;
    handleMapClick: (
      kind: 'machine' | 'system',
      clickedId: string,
      clickCount: number,
      choose: () => void,
      cx: unknown,
      getIndex: () => SnapshotIndex,
      dispatch: (action: NavAction, cx: unknown) => void,
    ) => void;
    handleEntityClick: (
      kind: 'machine' | 'system' | 'body',
      clickedId: string,
      clickCount: number,
      cx: unknown,
      getIndex: () => SnapshotIndex,
      dispatch: (action: NavAction, cx: unknown) => void,
    ) => void;
  };
}>('runtime/pointer-nav.ts');

const NOW = 1_760_000_000_000;

afterEach(() => {
  resetHerdrMock();
});

describe('PointerClickTracker', () => {
  const demoSnap = buildDemoSnapshot(NOW);
  const demoIdx = indexSnapshot(demoSnap);

  test('double-clicking a connected machine zooms, while an unavailable machine stays selected', () => {
    const tracker = new PointerClickTracker();
    const dispatched: NavAction[] = [];
    const cx = makeFakeContext();
    const connected = demoSnap.machines.find((m) => m.connection === 'connected');
    const unavailable = demoSnap.machines.find((m) => m.connection !== 'connected');
    expect(connected).toBeDefined();
    expect(unavailable).toBeDefined();

    tracker.handleEntityClick(
      'machine',
      connected?.id ?? '',
      2,
      cx,
      () => demoIdx,
      (a) => dispatched.push(a),
    );
    tracker.handleEntityClick(
      'machine',
      unavailable?.id ?? '',
      2,
      cx,
      () => demoIdx,
      (a) => dispatched.push(a),
    );
    tracker.handleEntityClick(
      'body',
      'planet:p1',
      2,
      cx,
      () => demoIdx,
      (a) => dispatched.push(a),
    );

    expect(dispatched).toEqual([
      { type: 'zoom-machine', machineId: connected?.id ?? '' },
      { type: 'select-machine', machineId: unavailable?.id ?? '' },
      { type: 'zoom-body', bodyId: 'planet:p1' },
    ]);
  });

  test('handles single select, same-position double-click zoom, click suppression, and nav reset', () => {
    const tracker = new PointerClickTracker();
    const dispatched: NavAction[] = [];
    let notified = 0;
    let stopped = 0;
    const cx = {
      ...makeFakeContext(),
      notify: () => {
        notified += 1;
      },
      stop_propagation: () => {
        stopped += 1;
      },
    };
    const sysId = demoSnap.systems[0]?.id ?? 'sys:1';

    // First click selects and records position from preceding root mouse-down
    tracker.handleRootMouseDown(
      { position: { x: 100, y: 120 } },
      cx,
      () => true,
      () => demoIdx,
      (a) => dispatched.push(a),
    );
    expect(notified).toBe(1);

    tracker.handleEntityClick(
      'system',
      sysId,
      1,
      cx,
      () => demoIdx,
      (a) => dispatched.push(a),
    );
    expect(dispatched).toEqual([{ type: 'select-system', systemId: sysId }]);

    // Second mouse-down at the same position zooms immediately and suppresses follow-up guarded click
    tracker.handleRootMouseDown(
      { position: { x: 101, y: 121 } },
      cx,
      () => false,
      () => demoIdx,
      (a) => dispatched.push(a),
    );
    expect(stopped).toBe(1);
    expect(dispatched).toEqual([
      { type: 'select-system', systemId: sysId },
      { type: 'zoom-system', systemId: sysId },
    ]);

    let guardedRan = 0;
    const guarded = tracker.guardClick(() => {
      guardedRan += 1;
    });
    guarded();
    expect(guardedRan).toBe(0);

    tracker.resetSuppression();
    guarded();
    expect(guardedRan).toBe(1);

    // Clearing pending click on tab switch prevents a subsequent mouse-down from double-clicking
    tracker.handleEntityClick(
      'body',
      'planet:a',
      1,
      cx,
      () => demoIdx,
      (a) => dispatched.push(a),
    );
    tracker.clearOnNavAction('switch-tab');
    const before = dispatched.length;
    tracker.handleRootMouseDown(
      { position: { x: 101, y: 121 } },
      cx,
      () => false,
      () => demoIdx,
      (a) => dispatched.push(a),
    );
    expect(dispatched.length).toBe(before);
  });

  test('on the map one click only chooses, and the second press opens the first thing once', () => {
    const tracker = new PointerClickTracker();
    const dispatched: NavAction[] = [];
    const cx = makeFakeContext();
    let chosen = 0;
    const down = (x: number) =>
      tracker.handleRootMouseDown(
        { position: { x, y: 120 } },
        cx,
        () => false,
        () => demoIdx,
        (a) => dispatched.push(a),
      );
    const click = (id: string, count: number) =>
      tracker.handleMapClick(
        'system',
        id,
        count,
        () => {
          chosen += 1;
          // Choosing closes the inspector, which is a step that forgets a pending click.
          tracker.clearOnNavAction('close-inspector');
        },
        cx,
        () => demoIdx,
        (a) => dispatched.push(a),
      );
    const open = { type: 'zoom-system', systemId: 'sys-nav' } as const;
    down(100);
    click('sys-nav', 1);
    expect([chosen, dispatched]).toEqual([1, []]);
    // A name or the panel lies under the pointer by now; its release is not a click of its own.
    down(101);
    click('sys-telemetry', 2);
    expect([chosen, dispatched]).toEqual([1, [open]]);
    // Two clicks on different suns are two choices.
    down(300);
    click('sys-nav', 1);
    down(400);
    click('sys-telemetry', 1);
    expect([chosen, dispatched]).toEqual([3, [open]]);
  });
});
