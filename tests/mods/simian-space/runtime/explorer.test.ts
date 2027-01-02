import { expect, test } from 'bun:test';
import {
  modelScale,
  OrbitPhases,
} from '../../../../src/mods/simian-space/model/body/orbit-rate.ts';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import { navigate } from '../../../../src/mods/simian-space/model/nav/reduce.ts';
import {
  createInitialNavState,
  type NavAction,
  type NavState,
} from '../../../../src/mods/simian-space/model/nav/state.ts';
import { wayInto } from '../../../../src/mods/simian-space/model/nav/way-in.ts';
import {
  indexSnapshot,
  type SnapshotIndex,
} from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { recentRoutes } from '../../../../src/mods/simian-space/model/traffic.ts';

test('orbit rate follows reported throughput independently of model tier', () => {
  const phases = new OrbitPhases();
  const angle = (
    writtenPerMin: number | null,
    status: 'working' | 'idle' = 'working',
    enabled = true,
  ) => {
    const body = {
      id: String(writtenPerMin) + status + enabled,
      status,
      rates: { writtenPerMin, readPerMin: null, readCachedPerMin: null, rateCovered: true },
    };
    phases.phase(body, 0, enabled);
    return phases.phase(body, 200, enabled);
  };
  expect(angle(5400)).toBeGreaterThan(angle(600));
  expect(angle(null)).toBeCloseTo(Math.PI / 300);
  expect(angle(0)).toBe(0);
  expect(angle(5400, 'idle')).toBe(0);
  expect(angle(5400, 'working', false)).toBe(0);
  const sizes = ['Haiku', 'Sonnet', 'Opus', 'Fable'].map((modelName) =>
    modelScale({ modelName, sizeBand: 'unknown' }),
  );
  for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThan(sizes[i - 1] ?? 0);
});
test('map orbits scale linearly with fresh tokens and cap at one lap per 40 seconds', () => {
  const degreesPerSecond = (
    readPerMin: number | null,
    readCachedPerMin: number | null,
    writtenPerMin: number | null,
  ) => {
    const phases = new OrbitPhases();
    const body = {
      id: 'pilot',
      status: 'working' as const,
      rates: { readPerMin, readCachedPerMin, writtenPerMin, rateCovered: true },
    };
    phases.phase(body, 0, true);
    return (phases.phase(body, 250, true) * 4 * 180) / Math.PI;
  };
  expect(degreesPerSecond(0, 0, 0)).toBe(0);
  expect(degreesPerSecond(220000, 220000, 0)).toBe(0);
  expect(degreesPerSecond(219000, 200000, 1000)).toBeCloseTo(3.6);
  expect(degreesPerSecond(null, null, 20000)).toBeCloseTo(3.6);
  expect(degreesPerSecond(100000, null, null)).toBeCloseTo(6);
  expect(degreesPerSecond(200000, 0, 0)).toBeCloseTo(9);
  expect(degreesPerSecond(1000000, 0, 5000)).toBeCloseTo(9);
});

test('changing throughput and pausing preserve the current orbital position', () => {
  const phases = new OrbitPhases();
  const agent = (writtenPerMin: number) => ({
    id: 'pilot',
    status: 'working' as const,
    rates: { writtenPerMin, readPerMin: null, readCachedPerMin: null, rateCovered: true },
  });
  phases.phase(agent(20000), 0, true);
  const changed = phases.phase(agent(200000), 250, true);
  expect(changed).toBeCloseTo(Math.PI / 200, 6);
  expect(phases.phase(agent(200000), 250, true)).toBe(changed);
  const paused = phases.phase(agent(200000), 500, false);
  expect(paused - changed).toBeCloseTo(Math.PI / 80, 6);
  expect(phases.phase(agent(20000), 750, true)).toBe(paused);
});

test('traffic combines both directions, caps, fades, and expires', () => {
  const m = {
    id: '1',
    fromId: 'a',
    toId: 'b',
    atMs: 0,
    fromLabel: 'A',
    toLabel: 'B',
    body: null,
    summary: '',
    systemId: 's',
  };
  const pair = [m, { ...m, id: '2', fromId: 'b', toId: 'a' }];
  expect(recentRoutes(pair, 0)).toHaveLength(1);
  expect(recentRoutes(pair, 0)[0]?.strength).toBe(0.5);
  expect(recentRoutes(pair, 1_800_000)[0]?.strength).toBe(0.25);
  expect(recentRoutes(pair, 3_600_000)).toHaveLength(0);
  expect(recentRoutes([...pair, ...pair, ...pair], 0)[0]?.strength).toBe(1);
});

import { importMod, installKitStandin } from '../kit-standin.ts';

await installKitStandin();
const { MapCamera } = await importMod<{
  MapCamera: new () => {
    resize(w: number, h: number, selected?: boolean, left?: number, overlay?: number): void;
    contain(x: number, y: number, w: number, h: number): unknown;
    fit(x: number, y: number, w: number, h: number, followBounds?: boolean): void;
    corner: { width: number; height: number } | null;
    zoom: number;
    x: number;
    y: number;
    wheel(d: number, p: { x: number; y: number }): void;
    down(x: number, y: number): void;
    move(x: number, y: number): boolean;
    up(cx?: unknown): boolean;
    hold(): () => void;
    click(): boolean;
    dragged: boolean;
    readonly fitZoom: number;
    readonly initialized: boolean;
    carry(x: number, y: number): void;
    rest(): void;
    step(factor: number): void;
    set(x: number, y: number, zoom: number, cx?: unknown): void;
    reset(cx?: unknown): void;
    readonly place: unknown;
    returnTo(place: unknown): void;
  };
}>('runtime/spatial-camera.ts');
const { AgentWorlds } = await importMod<{ AgentWorlds: new () => object }>(
  'runtime/agent-worlds.ts',
);
const { Explorer } = await importMod<{
  Explorer: new (
    worlds: object,
    select: () => void,
    switchTab: () => void,
  ) => {
    chosen: unknown;
    readonly chosenKey: string;
    readonly cameras: {
      readonly atlas: InstanceType<typeof MapCamera> & { readonly isGoingWhole: boolean };
    };
    prepared: unknown;
    readonly reveal: unknown;
    readonly atlas: { prepare(snapshot: unknown): boolean };
    showWhole(left: NavState, cx: unknown): void;
    returnToUniverse(snapshot: unknown): void;
    cards(): void;
    begin(reduced: boolean, machines: readonly object[]): void;
    flush(cx: unknown): void;
    motion: boolean;
    readonly orbits: { stepMs: number; moving: boolean };
    restoreMap(prev: NavState, next: NavState, action: NavAction, index: SnapshotIndex): boolean;
  };
}>('runtime/explorer.ts');

test('zoom anchors a world point and a drag keeps its click from activating a body', () => {
  const c = new MapCamera();
  c.resize(960, 500);
  c.fit(0, 0, 1100, 700);
  const pointer = { x: 225, y: 123 };
  const wx = (pointer.x - c.x) / c.zoom,
    wy = (pointer.y - c.y) / c.zoom;
  const before = c.zoom;
  c.wheel(-120, pointer);
  expect(c.zoom).not.toBe(before);
  expect((pointer.x - c.x) / c.zoom).toBeCloseTo(wx);
  expect((pointer.y - c.y) / c.zoom).toBeCloseTo(wy);
  c.down(0, 0);
  expect(c.move(1, 2)).toBe(false);
  expect(c.move(30, 10)).toBe(true);
  c.up();
  expect(c.dragged).toBe(true);
  c.down(30, 10);
  expect(c.dragged).toBe(false);
});

test('resizing keeps the selected card stable and clears a narrow overlay once', () => {
  const c = new MapCamera();
  c.resize(1100, 700);
  c.fit(0, 0, 1100, 700);
  const { x, y, zoom } = c;
  c.resize(728, 700, true);
  c.contain(98, 300, 140, 190);
  expect([c.x, c.y, c.zoom]).toEqual([x, y, zoom]);
  c.resize(728, 700, true, 0, 372);
  c.contain(600, 300, 140, 190);
  expect(c.x - x + 600 + 70).toBeCloseTo(356 - 16);
  c.down(0, 0);
  c.move(50, 0);
  c.up();
  const after = c.x;
  c.resize(1100, 700);
  expect(c.x).toBe(after);
  expect(c.zoom).toBe(zoom);
});

test('the whole stands beside a taken corner or above it, wherever it gets larger', () => {
  const at = (width: number, height: number, corner: { width: number; height: number } | null) => {
    const c = new MapCamera();
    c.corner = corner;
    c.resize(width, height);
    c.fit(0, 0, 1000, 800);
    const { x, y, zoom } = c;
    return { x, y, zoom };
  };
  expect(at(1100, 700, { width: 290, height: 500 })).toEqual(at(810, 700, null));
  expect(at(1100, 700, { width: 900, height: 200 })).toEqual(at(1100, 500, null));
});

test('things keep their size on the map when a panel takes a corner of it', () => {
  const c = new MapCamera();
  c.resize(1100, 700);
  c.fit(0, 0, 1000, 800);
  const { fitZoom, zoom } = c;
  c.corner = { width: 290, height: 500 };
  c.reset();
  expect(c.zoom).toBeLessThan(zoom);
  expect(c.fitZoom).toBe(fitZoom);
});

test('a map that shows the whole follows new places, and not a corner that is taken meanwhile', () => {
  const taken = { width: 290, height: 500 };
  const at = (corner: typeof taken | null, later: typeof taken | null) => {
    const c = new MapCamera();
    c.corner = corner;
    c.resize(1100, 700);
    c.fit(0, 0, 1000, 800, true);
    c.corner = later;
    c.fit(0, 0, 1400, 800, true);
    const { x, y, zoom } = c;
    return { x, y, zoom };
  };
  expect(at(null, taken)).toEqual(at(null, null));
  expect(at(taken, null)).toEqual(at(taken, taken));
  expect(at(taken, taken)).not.toEqual(at(null, null));
});

test('a drag ends when the window changes or the map is set elsewhere', () => {
  for (const change of [
    (c: InstanceType<typeof MapCamera>) => c.resize(900, 700),
    (c: InstanceType<typeof MapCamera>) => c.set(0, 0, 2),
  ]) {
    const c = new MapCamera();
    c.resize(1000, 800);
    c.fit(0, 0, 300, 300);
    c.down(0, 0);
    expect(c.move(40, 0)).toBe(true);
    change(c);
    expect(c.move(80, 0)).toBe(false);
  }
});

test('a press whose release never comes is forgotten by what moves the map', () => {
  const cx = { notify: () => {} };
  for (const move of [
    (c: InstanceType<typeof MapCamera>) => c.reset(cx),
    (c: InstanceType<typeof MapCamera>) => c.set(0, 0, 2, cx),
  ]) {
    const c = new MapCamera();
    c.resize(1000, 800);
    c.fit(0, 0, 300, 300);
    c.down(0, 0);
    move(c);
    const { x } = c;
    expect(c.move(40, 0)).toBe(false);
    expect(c.x).toBe(x);
    c.hold()();
    c.reset();
    c.down(0, 0);
    expect(c.up()).toBe(true);
  }
});

test('a click counts for the sky unless it began on a place, also when the drawing moves the map', () => {
  const c = new MapCamera();
  c.resize(1000, 800);
  c.fit(0, 0, 300, 300);
  c.hold()();
  c.down(0, 0);
  expect(c.up()).toBe(false);
  c.down(0, 0);
  c.set(0, 0, 2);
  expect(c.up()).toBe(true);
  // A button beside the map holds it without a `down`; the next press is one on the sky again.
  c.hold()();
  expect(c.up()).toBe(false);
  c.down(0, 0);
  expect(c.up()).toBe(true);
});

test('a press on a picture of the old size ends the glide, and a map still to be fitted is fitted', () => {
  const steps = new Set<unknown>();
  const cx = {
    notify() {},
    timer: {
      every(_ms: number, step: unknown) {
        steps.add(step);
        return { cancel: () => steps.delete(step) };
      },
    },
  };
  const c = new MapCamera();
  c.resize(1000, 800);
  c.fit(0, 0, 3000, 3000);
  c.step(2);
  c.reset(cx);
  const gliding = c.hold();
  c.resize(1200, 800);
  expect(steps.size).toBe(1);
  gliding();
  expect(steps.size).toBe(0);

  c.reset();
  const resting = c.hold();
  c.resize(700, 500);
  resting();
  c.fit(0, 0, 3000, 3000);
  expect(c.zoom).toBe(c.fitZoom);
});

test('the click that the host still reports after a drag of a place is none', () => {
  const c = new MapCamera();
  c.resize(1000, 800);
  c.fit(0, 0, 3000, 3000);
  const press = (by: number) => {
    c.hold()();
    c.down(0, 0);
    c.move(by, 0);
  };
  for (const isReleasedFirst of [false, true]) {
    press(60);
    const { x } = c;
    if (isReleasedFirst) c.up();
    expect([isReleasedFirst, c.click()]).toEqual([isReleasedFirst, false]);
    c.up();
    expect(c.x).toBe(x);
    // Less than a drag, and the next press starts anew.
    press(3);
    if (isReleasedFirst) c.up();
    expect([isReleasedFirst, c.click()]).toEqual([isReleasedFirst, true]);
    c.up();
  }
});

test('a click holds the map whether it comes before the release or after it', () => {
  for (const order of ['click first', 'release first', 'no click']) {
    const steps = new Set<(cx: unknown) => void>();
    const cx = {
      notify() {},
      timer: {
        every(_ms: number, step: (cx: unknown) => void) {
          steps.add(step);
          return { cancel: () => steps.delete(step) };
        },
      },
    };
    const c = new MapCamera();
    c.resize(1000, 800);
    c.fit(0, 0, 300, 300);
    c.step(2);
    const { zoom } = c;
    c.reset(cx);
    expect(steps.size).toBe(1);
    c.hold()();
    c.down(0, 0);
    expect(steps.size).toBe(0);
    if (order === 'click first') expect(c.click()).toBe(true);
    expect(c.up(cx)).toBe(false);
    if (order === 'release first') expect(c.click()).toBe(true);
    expect([order, steps.size, c.zoom]).toEqual([order, order === 'no click' ? 1 : 0, zoom]);
    expect(c.place).toMatchObject({ isWhole: true });
    // A card that opens beside the place takes room from the map, but is no hand.
    c.resize(700, 800, true);
    expect(c.place).toMatchObject({ isWhole: true });
    // A later press on the map at rest sends it nowhere.
    if (order === 'no click') continue;
    c.hold()();
    c.up(cx);
    expect([order, steps.size]).toEqual([order, 0]);
    if (order === 'click first') c.wheel(120, { x: 200, y: 300 });
    else c.set(10, 20, 2);
    expect(c.place).toMatchObject({ isWhole: false });

    // A button that leads elsewhere says so before the release.
    c.reset(cx);
    c.hold()();
    c.set(10, 20, 2);
    c.up(cx);
    expect([order, steps.size]).toEqual([order, 0]);
  }
});

/** A press holds this map midway to a place, or to the whole; each `tick` is one step of its glide. */
function heldMidway(isSelected: boolean) {
  const steps = new Set<(cx: unknown) => void>();
  const cx = {
    notify() {},
    timer: {
      every(_ms: number, step: (cx: unknown) => void) {
        steps.add(step);
        return { cancel: () => steps.delete(step) };
      },
    },
  };
  const c = new MapCamera();
  c.resize(1000, 800, isSelected);
  c.fit(0, 0, 300, 300);
  c.set(0, 0, 2);
  c.set(-200, -100, 2, cx);
  expect(steps.size).toBe(1);
  c.hold()();
  c.down(0, 0);
  expect(steps.size).toBe(0);
  return { c, cx, steps };
}
const poseOf = ({ x, y, zoom }: InstanceType<typeof MapCamera>) => ({ x, y, zoom });

test.each<[string, (c: InstanceType<typeof MapCamera>, isSelected: boolean) => void]>([
  ['a larger window', (c, isSelected) => c.resize(1300, 900, isSelected)],
  ['a smaller window', (c, isSelected) => c.resize(700, 600, isSelected)],
  ['a rail that folds', (c, isSelected) => c.resize(1000, 800, isSelected, 200)],
  ['a panel that covers a part', (c, isSelected) => c.resize(1000, 800, isSelected, 0, 300)],
  ['a choice that is taken back', (c, isSelected) => c.resize(1000, 800, !isSelected, 0, 300)],
  ['a place shown at once', (c) => c.set(10, 20, 2)],
  ['the small map', (c) => c.carry(40, 50)],
  ['the zoom button', (c) => c.step(1.25)],
  ['another choice that needs no step', (c) => c.rest()],
])(
  'a release that is no click leaves the map where %s has put it during the press',
  (_name, change) => {
    for (const isSelected of [false, true]) {
      const { c, cx, steps } = heldMidway(isSelected);
      change(c, isSelected);
      const shown = poseOf(c);
      c.up(cx);
      expect([isSelected, steps.size, poseOf(c)]).toEqual([isSelected, 0, shown]);
      expect(c.place).toMatchObject({ isWhole: false, pose: { panX: shown.x, panY: shown.y } });
    }
  },
);

test('a place that disappears during the press does not change where the map goes on to', () => {
  const { c, cx, steps } = heldMidway(true);
  c.fit(50, 50, 100, 100, true);
  c.up(cx);
  expect(steps.size).toBe(1);
  expect(c.place).toMatchObject({ isWhole: false, pose: { panX: -200, panY: -100, zoom: 2 } });
});

test.each<[string, (c: InstanceType<typeof MapCamera>) => void]>([
  ['the wheel', (c) => c.wheel(120, { x: 200, y: 300 })],
  ['the zoom button', (c) => c.step(1.25)],
  [
    'a drag',
    (c) => {
      c.down(0, 0);
      c.move(60, 0);
    },
  ],
  ['a place shown', (c) => c.set(10, 20, 2)],
  ['a smaller window', (c) => c.resize(600, 800)],
  [
    'a larger window with its drawing',
    (c) => {
      c.resize(1300, 800);
      c.fit(0, 0, 300, 300);
    },
  ],
  [
    'a panel beside a card',
    (c) => {
      c.resize(1000, 800, true);
      c.resize(700, 800, true, 300);
    },
  ],
])('a press on a place in the old picture keeps what %s has changed since', (_name, move) => {
  const [pressed, other] = [new MapCamera(), new MapCamera()];
  for (const c of [pressed, other]) {
    c.resize(1000, 800);
    c.fit(0, 0, 300, 300);
  }
  const press = pressed.hold();
  for (const c of [pressed, other]) move(c);
  press();
  for (const c of [pressed, other]) c.fit(0, 0, 300, 300);
  const pose = ({ x, y, zoom }: InstanceType<typeof MapCamera>) => [x, y, zoom];
  expect(pose(pressed)).toEqual(pose(other));
});

test('automatic atlas fit follows late systems until the user zooms', () => {
  const c = new MapCamera();
  c.resize(1000, 800);
  c.fit(0, 0, 300, 300, true);
  const first = c.zoom;
  c.fit(-500, -400, 1800, 1200, true);
  expect(c.zoom).toBeLessThan(first);
  expect(c.x + 400 * c.zoom).toBeCloseTo(500);
  c.wheel(120, { x: 200, y: 300 });
  const manual = [c.x, c.y, c.zoom];
  c.fit(-600, -200, 1500, 1400, true);
  expect([c.x, c.y, c.zoom]).toEqual(manual);
});

test('a map left behind stands at the same place again, also after it has grown', () => {
  const c = new MapCamera();
  c.resize(1000, 800);
  c.fit(0, 0, 300, 300, true);
  c.down(10, 10);
  const place = c.place;
  const { x, y, zoom } = c;
  // Another screen has a canvas of another height.
  c.resize(1000, 700);
  c.fit(-500, -400, 1800, 1200, true);
  c.returnTo(place);
  c.resize(1000, 800, true);
  c.fit(-500, -400, 1800, 1200, true);
  expect([c.x, c.y, c.zoom]).toEqual([x, y, zoom]);
  expect(c.move(200, 200)).toBe(false);
});

test('Back keeps the sun chosen while it is listed, and chooses nothing once it is gone', () => {
  const snapshot = buildDemoSnapshot(1_800_000_000_000);
  const listed = indexSnapshot(snapshot);
  const gone = indexSnapshot({
    ...snapshot,
    systems: snapshot.systems.filter((system) => system.id !== 'sys-nav'),
  });
  const target = { kind: 'system', systemId: 'sys-nav' } as const;
  for (const [index, key] of [
    [listed, 'star/sys-nav'],
    [gone, ''],
  ] as const) {
    const explorer = new Explorer(
      new AgentWorlds(),
      () => {},
      () => {},
    );
    explorer.chosen = target;
    const camera = explorer.cameras.atlas;
    camera.resize(1000, 800);
    camera.fit(0, 0, 300, 300, true);
    const before = [camera.x, camera.y, camera.zoom];
    const go = (state: NavState, action: NavAction, at: SnapshotIndex) => {
      const next = navigate(state, action, snapshot, at);
      explorer.restoreMap(state, next, action, at);
      return next;
    };
    const open = wayInto(target, listed);
    if (!open) throw new Error('Expected a way into the sun');
    const opened = go(
      createInitialNavState({
        demo: true,
        initialTab: null,
        initialScale: null,
      }),
      open.action,
      listed,
    );
    explorer.cards();
    expect(explorer.chosenKey).toBe('');
    camera.fit(-500, -400, 1800, 1200, true);
    go(opened, { type: 'back' }, index);
    expect(explorer.chosenKey).toBe(key);
    expect([camera.x, camera.y, camera.zoom]).toEqual(before);
  }
});

test('Back from the steps of an open agent marks the last one on the map, at the same place', () => {
  const snapshot = buildDemoSnapshot(1_800_000_000_000);
  const index = indexSnapshot(snapshot);
  const first = { kind: 'body', bodyId: 'planet-arch' } as const;
  const other = { kind: 'system', systemId: 'sys-nav' } as const;
  for (const [chosen, steps] of [
    [first, 0],
    [first, 1],
    [first, 2],
    [first, 3],
    [other, 1],
  ] as const) {
    const explorer = new Explorer(
      new AgentWorlds(),
      () => {},
      () => {},
    );
    explorer.chosen = chosen;
    const camera = explorer.cameras.atlas;
    camera.resize(1000, 800);
    camera.fit(0, 0, 300, 300, true);
    const before = [camera.x, camera.y, camera.zoom];
    let state = createInitialNavState({ demo: true, initialTab: null, initialScale: null });
    const go = (action: NavAction) => {
      const next = navigate(state, action, snapshot, index);
      explorer.restoreMap(state, next, action, index);
      state = next;
    };
    go({ type: 'zoom-body', bodyId: first.bodyId });
    explorer.cards();
    for (let step = 0; step < steps; step += 1) go({ type: 'step-peer', delta: 1 });
    const { camera: shown } = state;
    if (shown.tab !== 'universe' || shown.scale !== 'planet') throw new Error('No agent is open');
    // Three agents: the third step leads round to the first.
    expect(shown.bodyId === first.bodyId).toBe(steps % 3 === 0);
    camera.fit(-500, -400, 1800, 1200, true);
    go({ type: 'back' });
    expect(explorer.chosenKey).toBe(chosen === other ? 'star/sys-nav' : `world/${shown.bodyId}`);
    expect([camera.x, camera.y, camera.zoom]).toEqual(before);
  }
});

/** The map has been opened from a sun's own screen, and its places are not ready yet. */
function leaveSun() {
  const snapshot = buildDemoSnapshot(1_800_000_000_000);
  const explorer = new Explorer(
    new AgentWorlds(),
    () => {},
    () => {},
  );
  explorer.atlas.prepare(snapshot);
  explorer.prepared = snapshot;
  explorer.begin(false, snapshot.machines);
  explorer.cards();
  const nav = createInitialNavState({ demo: true, initialTab: null, initialScale: null });
  const open = wayInto({ kind: 'system', systemId: 'sys-nav' }, indexSnapshot(snapshot));
  if (!open) throw new Error('Expected a way into the sun');
  explorer.showWhole(navigate(nav, open.action, snapshot, indexSnapshot(snapshot)), {});
  const camera = explorer.cameras.atlas;
  camera.fit(0, 0, 300, 300, true);
  expect(camera.isGoingWhole).toBe(true);
  return { explorer, camera, snapshot };
}

test('the whole map still follows when the places have moved closer together meanwhile', () => {
  const { explorer, camera, snapshot } = leaveSun();
  explorer.returnToUniverse({ ...snapshot, systems: [], bodies: [] });
  expect(camera.initialized).toBe(false);
  expect(camera.isGoingWhole).toBe(true);
});

type Camera = InstanceType<typeof MapCamera>;
const drag = (camera: Camera, by: number) => {
  camera.down(0, 0);
  camera.move(by, 0);
  camera.up();
};
test.each<[string, (camera: Camera) => void]>([
  ['a wheel', (camera) => camera.wheel(-1, { x: 0, y: 0 })],
  ['a button that zooms', (camera) => camera.step(1.25)],
  ['a drag', (camera) => drag(camera, 40)],
  ['a jump on the small map', (camera) => camera.set(0, 0, 2, { notify: () => {} })],
  ['the button that fits', (camera) => camera.reset({ notify: () => {} })],
])('%s wins over a place whose data is still on the way', (_name, move) => {
  const { explorer, camera } = leaveSun();
  // The press of a click is no move, and neither is what the drawing does itself.
  drag(camera, 2);
  camera.set(0, 0, 1);
  expect(explorer.reveal).toEqual({ kind: 'system', systemId: 'sys-nav' });
  expect(camera.isGoingWhole).toBe(true);
  move(camera);
  expect(explorer.reveal).toBeNull();
  expect(camera.isGoingWhole).toBe(false);
});

test('messages go along with the steps of the orbits and never ask for more renders', () => {
  const asked: number[] = [];
  const cx = {
    notify: () => undefined,
    timer: {
      every: (ms: number) => {
        asked.push(ms);
        return { cancel: () => undefined };
      },
    },
  };
  const step = (motion: boolean, orbitMs: number | null) => {
    const explorer = new Explorer(
      new AgentWorlds(),
      () => {},
      () => {},
    );
    explorer.begin(false, []);
    explorer.motion = motion;
    if (orbitMs !== null) Object.assign(explorer.orbits, { moving: true, stepMs: orbitMs });
    asked.length = 0;
    explorer.flush(cx);
    return asked.slice();
  };
  expect(step(false, null)).toEqual([]);
  expect(step(false, 120)).toEqual([120]);
  expect(step(true, 120)).toEqual([120]);
  expect(step(true, 900)).toEqual([250]);
  expect(step(true, null)).toEqual([250]);
});
