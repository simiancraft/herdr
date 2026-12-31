import { afterEach, describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type { NavState } from '../../../../src/mods/simian-space/model/nav/state.ts';
import {
  createInitialNavState,
  pushHistory,
} from '../../../../src/mods/simian-space/model/nav/state.ts';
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

const { ViewHandles } = await importMod<{
  ViewHandles: new () => {
    laneSearchInput: {
      value: () => string;
      emit: (ev: string, e: unknown, cx: unknown) => void;
    } | null;
    boardUrlInput: {
      value: () => string;
      emit: (ev: string, e: unknown, cx: unknown) => void;
    } | null;
    settingsScroll: unknown;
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
}>('runtime/view-handles.ts');

const NOW = 1_760_000_000_000;

afterEach(() => {
  resetHerdrMock();
});

describe('ViewHandles', () => {
  const demoSnap = buildDemoSnapshot(NOW);
  const demoIdx = indexSnapshot(demoSnap);

  test('wires inputs, suppresses programmatic sync re-entry, syncs station/inspector scrolls, and releases on close', () => {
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

    const guide: NavState = { ...base, camera: { tab: 'settings', section: 'guide' } };
    handles.syncScroll(base, guide, demoSnap, demoIdx);
    const original = handles.settingsScroll;
    const another: NavState = {
      ...guide,
      camera: { tab: 'settings', section: 'guide' },
      history: pushHistory(guide),
    };
    handles.syncScroll(guide, another, demoSnap, demoIdx);
    expect(handles.settingsScroll).not.toBe(original);
    handles.syncScroll(another, guide, demoSnap, demoIdx);
    expect(handles.settingsScroll).toBe(original);
    handles.close();
    expect(handles.laneSearchInput).toBeNull();
    expect(handles.boardUrlInput).toBeNull();
    expect(handles.inspectorScroll).toBeNull();
    expect(handles.factoryScroll).toBeNull();
    expect(handles.agentsScroll).toBeNull();
    expect(handles.laneScroll).toBeNull();
  });
});
