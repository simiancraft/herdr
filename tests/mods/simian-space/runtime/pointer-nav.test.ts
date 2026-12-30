import { afterEach, describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type { NavAction, NavState } from '../../../../src/mods/simian-space/model/nav/state.ts';
import { createInitialNavState } from '../../../../src/mods/simian-space/model/nav/state.ts';
import type { SnapshotIndex } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { SimianSpaceSnapshot } from '../../../../src/mods/simian-space/model/types.ts';
import {
  importMod,
  installKitStandin,
  makeFakeContext,
  resetHerdrMock,
  scrollMock,
} from '../kit-standin.ts';

await installKitStandin();

const { PointerClickTracker, ViewHandles } = await importMod<{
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
    handleEntityClick: (
      kind: 'machine' | 'system' | 'body',
      clickedId: string,
      clickCount: number,
      cx: unknown,
      getIndex: () => SnapshotIndex,
      dispatch: (action: NavAction, cx: unknown) => void,
    ) => void;
  };
  ViewHandles: new () => {
    laneSearchInput: {
      value: () => string;
      emit: (ev: string, e: unknown, cx: unknown) => void;
    } | null;
    boardUrlInput: {
      value: () => string;
      emit: (ev: string, e: unknown, cx: unknown) => void;
    } | null;
    inspectorScroll: { release: () => void } | null;
    factoryScroll: { release: () => void } | null;
    agentsScroll: { release: () => void } | null;
    laneScroll: { release: () => void } | null;
    init: (callbacks: {
      onInputFocus: (kind: 'lane-search' | 'board-url') => void;
      onInputBlur: (kind: 'lane-search' | 'board-url') => void;
      onLaneFilterChange: (value: string, cx: unknown) => void;
      onBoardUrlChange: (value: string, cx: unknown) => void;
      onBoardUrlSubmit: (cx: unknown) => void;
    }) => void;
    close: () => void;
    syncFilter: (nextFilter: string) => void;
    syncBoardUrl: (nextUrl: string) => void;
    syncScroll: (
      prev: NavState,
      next: NavState,
      snapshot: SimianSpaceSnapshot,
      index: SnapshotIndex,
    ) => void;
  };
}>('runtime/pointer-nav.ts');

const NOW = 1_760_000_000_000;

afterEach(() => {
  resetHerdrMock();
});

describe('pointer-nav runtime controllers', () => {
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

  test('PointerClickTracker handles single select, same-position double-click zoom, click suppression, and nav reset', () => {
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

  test('ViewHandles wires inputs, suppresses programmatic sync re-entry, syncs station/inspector scrolls, and releases on close', () => {
    const handles = new ViewHandles();
    const events: string[] = [];
    const cx = makeFakeContext();

    handles.init({
      onInputFocus: (kind) => events.push(`focus:${kind}`),
      onInputBlur: (kind) => events.push(`blur:${kind}`),
      onLaneFilterChange: (value) => events.push(`filter:${value}`),
      onBoardUrlChange: (value) => events.push(`url:${value}`),
      onBoardUrlSubmit: () => events.push('submit'),
    });

    handles.laneSearchInput?.emit('focus', {}, cx);
    handles.laneSearchInput?.emit('blur', {}, cx);
    handles.syncFilter('needle');
    handles.syncFilter('needle');
    handles.syncBoardUrl('https://github.com/orgs/example/projects/1');
    // Programmatic sync updates values without re-entering change handlers
    expect(handles.laneSearchInput?.value()).toBe('needle');
    expect(handles.boardUrlInput?.value()).toBe('https://github.com/orgs/example/projects/1');
    expect(events).toEqual(['focus:lane-search', 'blur:lane-search']);

    // User change and submit fire callbacks
    handles.laneSearchInput?.emit('change', {}, cx);
    handles.boardUrlInput?.emit('change', {}, cx);
    handles.boardUrlInput?.emit('submit', {}, cx);
    expect(events).toEqual([
      'focus:lane-search',
      'blur:lane-search',
      'filter:needle',
      'url:https://github.com/orgs/example/projects/1',
      'submit',
    ]);

    // syncScroll resets inspector, factory branch, and centers the station lane anchor
    const base = createInitialNavState({
      demo: true,
      initialTab: 'factories',
      initialScale: null,
    });
    const fac = demoSnap.factories[0];
    const station = fac?.stations.find((s) => s.cardIds.length >= 2);
    expect(station).toBeDefined();
    const stationId = station?.id ?? 'A1';
    const anchorCardId = station?.cardIds[1] ?? null;
    expect(anchorCardId).not.toBeNull();
    const next: NavState = {
      ...base,
      narrowFactoryBranch: 'decisions',
      selection: { kind: 'station', factoryId: fac?.id ?? 'fac-1', stationId },
      inspectorScrollIndex: 2,
      laneScrollAnchorId: anchorCardId,
    };
    scrollMock.inspectorScrollToCalls.length = 0;
    scrollMock.laneScrollToCalls.length = 0;
    handles.syncScroll(base, next, demoSnap, demoIdx);
    expect(scrollMock.inspectorScrollToCalls).toContain(2);
    expect(scrollMock.laneScrollToCalls).toContainEqual({ index: 1, strategy: 'center' });

    handles.close();
    expect(handles.laneSearchInput).toBeNull();
    expect(handles.boardUrlInput).toBeNull();
    expect(handles.inspectorScroll).toBeNull();
    expect(handles.factoryScroll).toBeNull();
    expect(handles.agentsScroll).toBeNull();
    expect(handles.laneScroll).toBeNull();
  });
});
