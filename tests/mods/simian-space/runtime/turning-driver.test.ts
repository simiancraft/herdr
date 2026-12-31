import { afterEach, describe, expect, test } from 'bun:test';
import {
  createInitialDebugState,
  type DebugScreenState,
} from '../../../../src/mods/simian-space/model/body/debug-state.ts';
import type {
  BakedPlanetFramePaths,
  BakedSpherePaths,
  BakedSphereResult,
  BakedTexturePaths,
  PlanetSphereBakeHandle,
  PlanetTextureBakeHandle,
  PlanetTextureBakeResult,
  SvgPlanetDefinition,
  SvgPlanetSizePx,
} from '../../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';
import { herdrMock, importMod, installKitStandin, resetHerdrMock } from '../kit-standin.ts';

await installKitStandin();

interface TurningDriverDeps {
  readonly clock?: () => number;
  readonly startTextureBake?: (def: SvgPlanetDefinition, width: number) => PlanetTextureBakeHandle;
  readonly startSphereBake?: (
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
  ) => PlanetSphereBakeHandle;
}

interface TurningDriverLike {
  sync: (
    state: DebugScreenState,
    activeOnScreen: boolean,
    reducedMotion: boolean,
    cx: unknown,
  ) => void;
  stop: (cleanupFiles: boolean) => void;
  close: () => void;
  viewProps: () => {
    readonly turningDisplayedPaths: Readonly<Record<SvgPlanetSizePx, string | null>>;
    readonly turningPendingPaths: Readonly<Record<SvgPlanetSizePx, readonly string[]>>;
    readonly turningLoadPendingPaths: readonly string[];
    readonly onTurningPendingLoaded: (size: SvgPlanetSizePx, path: string, cx: unknown) => void;
    readonly onTurningLoadPendingLoaded: (path: string, cx: unknown) => void;
    readonly turningTelemetry: {
      readonly baking: boolean;
      readonly bakeProgress: number;
      readonly bakeWallMs: number;
      readonly phase: number;
      readonly perSize: Readonly<
        Record<
          SvgPlanetSizePx,
          {
            readonly loadedHz: number;
            readonly displayedHz: number;
            readonly sphereMs: number;
          }
        >
      >;
    };
    readonly turningLoadTelemetry: {
      readonly bakingWorldIndex: number;
      readonly totalWorlds: number;
      readonly bakeWallMs: number;
      readonly sphereMs: number;
      readonly loadedHz: number;
      readonly displayedHz: number;
    };
  };
}

const { TurningPlanetDriver } = await importMod<{
  TurningPlanetDriver: new (
    store: unknown,
    onError: (message: string) => void,
    deps?: TurningDriverDeps,
  ) => TurningDriverLike;
}>('runtime/turning-driver.ts');

interface FakeTimerEntry {
  readonly id: number;
  readonly intervalMs: number;
  readonly handler: (cx: unknown) => void;
  cancelled: boolean;
  nextDueMs: number;
}

function makeFakeHarness() {
  let nowMs = 1000;
  let nextTimerId = 1;
  const timers: FakeTimerEntry[] = [];
  const startedIntervals: number[] = [];
  const notifyTimestamps: number[] = [];
  let maxConcurrentTimers = 0;

  const activeTimers = () => timers.filter((t) => !t.cancelled);

  const cx = {
    notify: () => {
      notifyTimestamps.push(nowMs);
    },
    sleep: (ms = 0) => {
      nowMs += ms;
      return Promise.resolve();
    },
    spawn: (fn: (asyncCx: unknown) => Promise<void>) => {
      fn(cx).catch(() => {});
      return { cancel: () => {}, is_done: () => true };
    },
    timer: {
      every: (ms: number, handler: (timerCx: unknown) => void) => {
        const entry: FakeTimerEntry = {
          id: nextTimerId++,
          intervalMs: ms,
          handler,
          cancelled: false,
          nextDueMs: nowMs + ms,
        };
        timers.push(entry);
        startedIntervals.push(ms);
        maxConcurrentTimers = Math.max(maxConcurrentTimers, activeTimers().length);
        return {
          cancel: () => {
            entry.cancelled = true;
          },
          is_done: () => entry.cancelled,
        };
      },
    },
  };

  /**
   * Fires the next due active timer once, matching Herdr's `timer.every(ms)` semantics
   * (wait `ms` AFTER the handler returns).
   */
  const fireNextTimer = (): FakeTimerEntry | null => {
    const live = activeTimers().sort((a, b) => a.nextDueMs - b.nextDueMs);
    const next = live[0];
    if (next === undefined) return null;
    if (next.nextDueMs > nowMs) {
      nowMs = next.nextDueMs;
    }
    next.handler(cx);
    if (!next.cancelled) {
      next.nextDueMs = nowMs + next.intervalMs;
    }
    return next;
  };

  const flushMicrotasks = async (rounds = 6): Promise<void> => {
    for (let i = 0; i < rounds; i += 1) {
      await Promise.resolve();
    }
  };

  return {
    cx,
    clock: () => nowMs,
    advanceClock: (ms: number) => {
      nowMs += ms;
    },
    activeTimers,
    startedIntervals,
    notifyTimestamps,
    maxConcurrentTimers: () => maxConcurrentTimers,
    fireNextTimer,
    flushMicrotasks,
  };
}

function makeFakeStore() {
  const texDisk = new Map<string, BakedTexturePaths>();
  const sphereDisk = new Map<string, BakedSpherePaths>();
  const turningWrites: { readonly size: SvgPlanetSizePx; readonly phase: number }[] = [];
  const loadBatchWrites: { readonly basePhase: number; readonly count: number }[] = [];
  let frameSeq = 0;

  return {
    turningWrites,
    loadBatchWrites,
    probeBakedTextures: (def: SvgPlanetDefinition): Promise<BakedTexturePaths | null> =>
      Promise.resolve(texDisk.get(def.key) ?? null),
    saveBakedTextures: (
      def: SvgPlanetDefinition,
      _textures: PlanetTextureBakeResult,
    ): Promise<BakedTexturePaths> => {
      const paths: BakedTexturePaths = {
        surface: `/tmp/${def.key}-surface.png`,
        water: `/tmp/${def.key}-water.png`,
        clouds: `/tmp/${def.key}-clouds.png`,
        highClouds: `/tmp/${def.key}-highClouds.png`,
      };
      texDisk.set(def.key, paths);
      return Promise.resolve(paths);
    },
    probeBakedSphere: (
      def: SvgPlanetDefinition,
      size: SvgPlanetSizePx,
    ): Promise<BakedSpherePaths | null> =>
      Promise.resolve(sphereDisk.get(`${def.key}-${size}`) ?? null),
    saveBakedSphere: (
      def: SvgPlanetDefinition,
      size: SvgPlanetSizePx,
      _sphere: BakedSphereResult,
    ): Promise<BakedSpherePaths> => {
      const paths: BakedSpherePaths = {
        map: `/tmp/${def.key}-${size}-map.png`,
        light: `/tmp/${def.key}-${size}-light.png`,
        air: `/tmp/${def.key}-${size}-air.png`,
        glint: `/tmp/${def.key}-${size}-glint.png`,
      };
      sphereDisk.set(`${def.key}-${size}`, paths);
      return Promise.resolve(paths);
    },
    writeTurningFrame: (
      def: SvgPlanetDefinition,
      phase: number,
      size: SvgPlanetSizePx,
      _paths: BakedPlanetFramePaths,
    ) => {
      turningWrites.push({ size, phase });
      return Promise.resolve({
        path: `data/simian-space/planets/turn-${def.key}-${size}-${++frameSeq}.svg`,
        generateMs: 1,
        writeMs: 0.5,
        bytes: 100,
      });
    },
    writeTurningLoadBatch: (
      items: readonly {
        readonly def: SvgPlanetDefinition;
        readonly phase: number;
        readonly paths: BakedPlanetFramePaths;
      }[],
      size: SvgPlanetSizePx,
    ) => {
      loadBatchWrites.push({ basePhase: items[0]?.phase ?? 0, count: items.length });
      return Promise.resolve({
        batchId: ++frameSeq,
        paths: items.map(
          (_, idx) => `data/simian-space/planets/tload-${size}-${frameSeq}-${idx}.svg`,
        ),
        generateMs: 2,
        writeMs: 1,
      });
    },
    unlinkTurningFrame: () => {},
    cleanupTurningFrames: () => {},
    unlinkTurningLoadPaths: () => {},
    cleanupTurningLoadFrames: () => {},
    diskFileCount: () => texDisk.size * 4 + sphereDisk.size * 4,
  };
}

function makeFakeTextureHandle(
  totalSlices: number,
  sliceCostMs: number,
  advanceClock: (ms: number) => void,
  recordedBudgets: number[],
): PlanetTextureBakeHandle {
  let stepIndex = 0;
  return {
    step(budgetMs: number) {
      recordedBudgets.push(budgetMs);
      advanceClock(sliceCostMs);
      stepIndex += 1;
      const done = stepIndex >= totalSlices;
      return { done, progress: Math.min(1, stepIndex / totalSlices) };
    },
    result(): PlanetTextureBakeResult {
      return {
        width: 256,
        height: 128,
        surface: new Uint8Array(4),
        water: new Uint8Array(4),
        clouds: new Uint8Array(4),
        highClouds: new Uint8Array(4),
      };
    },
  };
}

function makeFakeSphereHandle(
  size: SvgPlanetSizePx,
  totalSlices: number,
  sliceCostMs: number,
  advanceClock: (ms: number) => void,
  recordedBudgets: number[],
): PlanetSphereBakeHandle {
  let stepIndex = 0;
  return {
    step(budgetMs: number) {
      recordedBudgets.push(budgetMs);
      advanceClock(sliceCostMs);
      stepIndex += 1;
      const done = stepIndex >= totalSlices;
      return { done, progress: Math.min(1, stepIndex / totalSlices) };
    },
    result(): BakedSphereResult {
      return {
        size,
        map: new Uint8Array(4),
        light: new Uint8Array(4),
        air: new Uint8Array(4),
        glint: new Uint8Array(4),
      };
    },
  };
}

afterEach(() => {
  resetHerdrMock();
});

describe('TurningPlanetDriver', () => {
  test('uses 4 ms wait with 5 ms slices during texture and sphere bakes, returns to 16 ms after, and never runs two timers at once', async () => {
    const h = makeFakeHarness();
    const store = makeFakeStore();
    const texBudgets: number[] = [];
    const sphereBudgets: number[] = [];
    const errors: string[] = [];

    const driver = new TurningPlanetDriver(store, (msg) => errors.push(msg), {
      clock: h.clock,
      startTextureBake: () => makeFakeTextureHandle(30, 5, h.advanceClock, texBudgets),
      startSphereBake: (_def, size) =>
        makeFakeSphereHandle(size, 3, 5, h.advanceClock, sphereBudgets),
    });

    const state: DebugScreenState = {
      ...createInitialDebugState(),
      section: 'turning',
      turningPlaying: true,
    };

    driver.sync(state, true, false, h.cx);
    await h.flushMicrotasks();

    // Texture bake starts on a 4 ms timer, single owner.
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(4);
    expect(driver.viewProps().turningTelemetry.baking).toBe(true);

    // Track intermediate notifications during the 30-slice texture bake (5 ms work + 4 ms wait = 9 ms/slice).
    const notifiesBeforeSlices = h.notifyTimestamps.length;
    const textureTickIntervals: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      const fired = h.fireNextTimer();
      expect(fired).not.toBeNull();
      if (fired !== null) textureTickIntervals.push(fired.intervalMs);
      expect(h.activeTimers().length).toBeLessThanOrEqual(1);
    }

    // All 30 texture slices ran with 4 ms wait and 5 ms budget.
    expect(textureTickIntervals.every((ms) => ms === 4)).toBe(true);
    expect(texBudgets).toHaveLength(30);
    expect(texBudgets.every((b) => b === 5)).toBe(true);

    // Progress notifications during texture bake stay at <= 1 per 100 ms (plus the completion notify).
    const bakeNotifies = h.notifyTimestamps.slice(notifiesBeforeSlices);
    const intermediateNotifies = bakeNotifies.slice(0, -1);
    expect(intermediateNotifies.length).toBeGreaterThanOrEqual(2);
    expect(intermediateNotifies.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < intermediateNotifies.length; i += 1) {
      const prev = intermediateNotifies[i - 1] ?? 0;
      const curr = intermediateNotifies[i] ?? 0;
      expect(curr - prev).toBeGreaterThanOrEqual(100);
    }

    // Immediately after texture bake finishes (while saving), the 4 ms timer is cancelled.
    expect(h.activeTimers()).toHaveLength(0);

    // Advance microtasks so texture save finishes and sphere bakes (256, 96, 32) run.
    const sphereTickIntervals: number[] = [];
    for (let s = 0; s < 3; s += 1) {
      await h.flushMicrotasks();
      expect(h.activeTimers()).toHaveLength(1);
      expect(h.activeTimers()[0]?.intervalMs).toBe(4);
      for (let i = 0; i < 3; i += 1) {
        const fired = h.fireNextTimer();
        expect(fired).not.toBeNull();
        if (fired !== null) sphereTickIntervals.push(fired.intervalMs);
      }
      // Cancelled immediately when each sphere bake ends before disk save.
      expect(h.activeTimers()).toHaveLength(0);
    }

    expect(sphereTickIntervals).toEqual([4, 4, 4, 4, 4, 4, 4, 4, 4]);
    expect(sphereBudgets).toHaveLength(9);
    expect(sphereBudgets.every((b) => b === 5)).toBe(true);

    // After the final sphere saves, steady turning resumes on a 16 ms timer.
    await h.flushMicrotasks();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(16);
    expect(h.maxConcurrentTimers()).toBe(1);
    expect(errors).toEqual([]);

    driver.close();
    expect(h.activeTimers()).toHaveLength(0);
  });

  test('cancels the timer when the bake ends with turning paused', async () => {
    const h = makeFakeHarness();
    const store = makeFakeStore();
    const driver = new TurningPlanetDriver(store, () => {}, {
      clock: h.clock,
      startTextureBake: () => makeFakeTextureHandle(3, 5, h.advanceClock, []),
      startSphereBake: (_def, size) => makeFakeSphereHandle(size, 2, 5, h.advanceClock, []),
    });

    const playingState: DebugScreenState = {
      ...createInitialDebugState(),
      section: 'turning',
      turningPlaying: true,
    };
    const pausedState: DebugScreenState = {
      ...playingState,
      turningPlaying: false,
    };

    driver.sync(playingState, true, false, h.cx);
    await h.flushMicrotasks();
    expect(h.activeTimers()[0]?.intervalMs).toBe(4);

    // Pause turning while baking: bake still finishes at 4 ms, then timer cancels completely.
    driver.sync(pausedState, true, false, h.cx);
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(4);

    for (let i = 0; i < 3; i += 1) h.fireNextTimer();
    for (let s = 0; s < 3; s += 1) {
      await h.flushMicrotasks();
      for (let i = 0; i < 2; i += 1) h.fireNextTimer();
    }
    await h.flushMicrotasks();

    expect(h.activeTimers()).toHaveLength(0);
    expect(h.maxConcurrentTimers()).toBe(1);
  });

  test('uses 4 ms wait for 4-world load test texture and sphere bakes and returns to 16 ms after', async () => {
    const h = makeFakeHarness();
    const store = makeFakeStore();
    const texBudgets: number[] = [];
    const sphereBudgets: number[] = [];
    const errors: string[] = [];

    const driver = new TurningPlanetDriver(store, (msg) => errors.push(msg), {
      clock: h.clock,
      startTextureBake: () => makeFakeTextureHandle(2, 5, h.advanceClock, texBudgets),
      startSphereBake: (_def, size) =>
        makeFakeSphereHandle(size, 2, 5, h.advanceClock, sphereBudgets),
    });

    const loadState: DebugScreenState = {
      ...createInitialDebugState(),
      section: 'stress',
      turningLoadPlaying: true,
      stressCount: 20,
    };

    driver.sync(loadState, true, false, h.cx);
    await h.flushMicrotasks();

    // All 4 shared worlds run texture (2 slices) + sphere (2 slices) at 4 ms wait.
    for (let worldIdx = 0; worldIdx < 4; worldIdx += 1) {
      expect(h.activeTimers()).toHaveLength(1);
      expect(h.activeTimers()[0]?.intervalMs).toBe(4);
      h.fireNextTimer();
      h.fireNextTimer();
      expect(h.activeTimers()).toHaveLength(0);

      await h.flushMicrotasks();
      expect(h.activeTimers()).toHaveLength(1);
      expect(h.activeTimers()[0]?.intervalMs).toBe(4);
      h.fireNextTimer();
      h.fireNextTimer();
      expect(h.activeTimers()).toHaveLength(0);

      await h.flushMicrotasks();
    }

    expect(texBudgets).toHaveLength(8);
    expect(texBudgets.every((b) => b === 5)).toBe(true);
    expect(sphereBudgets).toHaveLength(8);
    expect(sphereBudgets.every((b) => b === 5)).toBe(true);

    // After all 4 worlds are ready, load test transitions to 16 ms turning ticks.
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(16);
    expect(h.maxConcurrentTimers()).toBe(1);
    expect(errors).toEqual([]);

    driver.close();
    expect(h.activeTimers()).toHaveLength(0);
  });

  test('hides during a bake with one 250 ms visibility poll doing no work and resumes at 4 ms without sync()', async () => {
    const h = makeFakeHarness();
    const store = makeFakeStore();
    const texBudgets: number[] = [];
    const sphereBudgets: number[] = [];
    const driver = new TurningPlanetDriver(store, () => {}, {
      clock: h.clock,
      startTextureBake: () => makeFakeTextureHandle(5, 5, h.advanceClock, texBudgets),
      startSphereBake: (_def, size) =>
        makeFakeSphereHandle(size, 2, 5, h.advanceClock, sphereBudgets),
    });

    const turningState: DebugScreenState = {
      ...createInitialDebugState(),
      section: 'turning',
      turningPlaying: true,
    };

    driver.sync(turningState, true, false, h.cx);
    await h.flushMicrotasks();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(4);

    // Run 2 texture slices at 4 ms before hiding.
    h.fireNextTimer();
    h.fireNextTimer();
    expect(texBudgets).toHaveLength(2);
    expect(store.turningWrites).toHaveLength(0);

    // Hide the window: the next tick switches to a single 250 ms poll and runs no bake step.
    herdrMock.window = () => ({ visible: false });
    h.fireNextTimer();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(250);
    expect(texBudgets).toHaveLength(2);
    expect(sphereBudgets).toHaveLength(0);
    expect(store.turningWrites).toHaveLength(0);

    // While hidden, repeated 250 ms ticks call no bake step and request no picture.
    for (let i = 0; i < 8; i += 1) {
      const fired = h.fireNextTimer();
      expect(fired?.intervalMs).toBe(250);
      expect(h.activeTimers()).toHaveLength(1);
      expect(h.activeTimers()[0]?.intervalMs).toBe(250);
    }
    expect(texBudgets).toHaveLength(2);
    expect(sphereBudgets).toHaveLength(0);
    expect(store.turningWrites).toHaveLength(0);

    // Show again WITHOUT calling sync(): the 250 ms poll restores the 4 ms bake timer.
    herdrMock.window = () => ({ visible: true });
    const wakeTick = h.fireNextTimer();
    expect(wakeTick?.intervalMs).toBe(250);
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(4);
    expect(texBudgets).toHaveLength(2);

    // Remaining 3 texture slices finish at 4 ms.
    for (let i = 0; i < 3; i += 1) {
      const fired = h.fireNextTimer();
      expect(fired?.intervalMs).toBe(4);
    }
    expect(texBudgets).toHaveLength(5);
    expect(h.activeTimers()).toHaveLength(0);

    // Also hide mid-sphere-bake and verify return without sync().
    await h.flushMicrotasks();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(4);
    h.fireNextTimer();
    expect(sphereBudgets).toHaveLength(1);

    herdrMock.window = () => ({ visible: false });
    h.fireNextTimer();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(250);
    for (let i = 0; i < 4; i += 1) h.fireNextTimer();
    expect(sphereBudgets).toHaveLength(1);
    expect(store.turningWrites).toHaveLength(0);

    herdrMock.window = () => ({ visible: true });
    h.fireNextTimer();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(4);

    // Finish remaining sphere slices (1 left on 256 + 2 on 96 + 2 on 32) at 4 ms.
    h.fireNextTimer();
    for (let s = 0; s < 2; s += 1) {
      await h.flushMicrotasks();
      expect(h.activeTimers()[0]?.intervalMs).toBe(4);
      h.fireNextTimer();
      h.fireNextTimer();
    }
    await h.flushMicrotasks();
    expect(sphereBudgets).toHaveLength(6);
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(16);
    expect(h.maxConcurrentTimers()).toBe(1);

    driver.close();
    expect(h.activeTimers()).toHaveLength(0);
  });

  test('SVG rotation shares the bake timer, holds its displayed phase when hidden, and pauses cleanly', async () => {
    const h = makeFakeHarness();
    const store = makeFakeStore();
    const driver = new TurningPlanetDriver(store, () => {}, {
      clock: h.clock,
      startTextureBake: () => makeFakeTextureHandle(1, 5, h.advanceClock, []),
      startSphereBake: (_def, size) => makeFakeSphereHandle(size, 1, 5, h.advanceClock, []),
    });
    const moving = { ...createInitialDebugState(), svgWeatherMoving: true };
    driver.sync(moving, true, false, h.cx);
    await h.flushMicrotasks();
    for (let i = 0; i < 4; i++) {
      expect(h.fireNextTimer()?.intervalMs).toBe(4);
      await h.flushMicrotasks();
    }
    const advance = async () => {
      expect(h.fireNextTimer()?.intervalMs).toBe(16);
      await h.flushMicrotasks();
      const props = driver.viewProps();
      for (const size of [256, 96, 32] as const) {
        for (const path of props.turningPendingPaths[size])
          props.onTurningPendingLoaded(size, path, h.cx);
      }
    };
    await advance();
    expect(store.turningWrites.map((w) => w.phase)).toEqual([0, 0, 0]);
    h.advanceClock(2500);
    await advance();
    const phase = store.turningWrites.at(-1)?.phase;
    expect(phase).toBeCloseTo(2.5 / 60, 9);
    const held = driver.viewProps().turningDisplayedPaths[256];
    expect(held).toBeString();
    herdrMock.window = () => ({ visible: false });
    h.fireNextTimer();
    const notifications = h.notifyTimestamps.length;
    for (let i = 0; i < 24; i++) expect(h.fireNextTimer()?.intervalMs).toBe(250);
    expect(h.notifyTimestamps).toHaveLength(notifications);
    expect(store.turningWrites).toHaveLength(6);
    herdrMock.window = () => ({ visible: true });
    expect(h.fireNextTimer()?.intervalMs).toBe(250);
    expect(driver.viewProps().turningDisplayedPaths[256]).toBe(held);
    await advance();
    expect(store.turningWrites).toHaveLength(9);
    expect(store.turningWrites.at(-1)?.phase).toBe(phase);
    const last = driver.viewProps().turningDisplayedPaths[256];
    driver.sync({ ...moving, svgWeatherMoving: false }, true, false, h.cx);
    expect(h.activeTimers()).toHaveLength(0);
    expect(driver.viewProps().turningDisplayedPaths[256]).toBe(last);
    driver.sync(moving, true, false, h.cx);
    await advance();
    expect(store.turningWrites.at(-1)?.phase).toBe(phase);
    driver.sync(moving, true, true, h.cx);
    expect(h.activeTimers()).toHaveLength(0);
    expect(h.maxConcurrentTimers()).toBe(1);
    driver.close();
  });

  test('hides during turning with one 250 ms poll, resumes at 16 ms without sync(), preserves phase, and restarts the displayed-rate window', async () => {
    const h = makeFakeHarness();
    const store = makeFakeStore();
    const texBudgets: number[] = [];
    const sphereBudgets: number[] = [];
    const driver = new TurningPlanetDriver(store, () => {}, {
      clock: h.clock,
      startTextureBake: () => makeFakeTextureHandle(1, 5, h.advanceClock, texBudgets),
      startSphereBake: (_def, size) =>
        makeFakeSphereHandle(size, 1, 5, h.advanceClock, sphereBudgets),
    });

    const periodSec = 20 as const;
    const turningState: DebugScreenState = {
      ...createInitialDebugState(),
      section: 'turning',
      turningPlaying: true,
      turningPeriodSec: periodSec,
    };

    // Complete initial 1-slice texture and 1-slice sphere bakes.
    driver.sync(turningState, true, false, h.cx);
    await h.flushMicrotasks();
    h.fireNextTimer();
    for (let s = 0; s < 3; s += 1) {
      await h.flushMicrotasks();
      h.fireNextTimer();
    }
    await h.flushMicrotasks();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(16);

    const stepTurningAndLoad = async () => {
      const fired = h.fireNextTimer();
      expect(fired?.intervalMs).toBe(16);
      await h.flushMicrotasks();
      const props = driver.viewProps();
      for (const size of [256, 96, 32] as const) {
        for (const path of props.turningPendingPaths[size]) {
          props.onTurningPendingLoaded(size, path, h.cx);
        }
      }
    };

    // Run for > 3000 ms so the displayed-rate window is saturated before hiding.
    for (let i = 0; i < 200; i += 1) {
      await stepTurningAndLoad();
    }
    const writesBeforeHide = store.turningWrites.length;
    const phaseBeforeHide = store.turningWrites[writesBeforeHide - 1]?.phase ?? 0;
    const displayedBeforeHide = driver.viewProps().turningTelemetry.perSize[256].displayedHz;
    const texStepsBeforeHide = texBudgets.length;
    const sphereStepsBeforeHide = sphereBudgets.length;
    expect(displayedBeforeHide).toBeGreaterThan(50);

    // Hide the window: next 16 ms tick switches to one 250 ms poll and requests no picture.
    herdrMock.window = () => ({ visible: false });
    h.fireNextTimer();
    await h.flushMicrotasks();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(250);
    expect(store.turningWrites).toHaveLength(writesBeforeHide);

    // Stay hidden for 6000 ms (half a full 12 s turn): 250 ms poll does no work.
    for (let i = 0; i < 24; i += 1) {
      const fired = h.fireNextTimer();
      expect(fired?.intervalMs).toBe(250);
      expect(h.activeTimers()).toHaveLength(1);
      expect(h.activeTimers()[0]?.intervalMs).toBe(250);
    }
    await h.flushMicrotasks();
    expect(store.turningWrites).toHaveLength(writesBeforeHide);
    expect(texBudgets).toHaveLength(texStepsBeforeHide);
    expect(sphereBudgets).toHaveLength(sphereStepsBeforeHide);

    // Show again WITHOUT calling sync(): 250 ms poll restores 16 ms and restarts rate window.
    herdrMock.window = () => ({ visible: true });
    const wakeTick = h.fireNextTimer();
    expect(wakeTick?.intervalMs).toBe(250);
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(16);
    expect(store.turningWrites).toHaveLength(writesBeforeHide);
    expect(driver.viewProps().turningTelemetry.phase).toBeCloseTo(phaseBeforeHide, 9);
    expect(driver.viewProps().turningTelemetry.perSize[256].displayedHz).toBe(0);

    // First 16 ms turning tick after return continues smoothly from where it stopped (+16 ms).
    await stepTurningAndLoad();
    expect(store.turningWrites.length).toBeGreaterThan(writesBeforeHide);
    const firstWriteAfterShow = store.turningWrites[writesBeforeHide];
    const expectedNextPhase = (phaseBeforeHide + 16 / (periodSec * 1000)) % 1;
    expect(firstWriteAfterShow?.phase).toBeCloseTo(expectedNextPhase, 9);

    // After ~512 ms of post-return frames, the restarted window reports full ~62 Hz (not diluted by 3 s).
    for (let i = 0; i < 31; i += 1) {
      await stepTurningAndLoad();
    }
    const displayedAfterReturn = driver.viewProps().turningTelemetry.perSize[256].displayedHz;
    expect(displayedAfterReturn).toBeGreaterThan(50);
    expect(h.maxConcurrentTimers()).toBe(1);

    driver.close();
    expect(h.activeTimers()).toHaveLength(0);
  });

  test('hides during 4-world load turning with one 250 ms poll, resumes at 16 ms without sync(), preserves phase, and restarts its rate window', async () => {
    const h = makeFakeHarness();
    const store = makeFakeStore();
    const driver = new TurningPlanetDriver(store, () => {}, {
      clock: h.clock,
      startTextureBake: () => makeFakeTextureHandle(1, 5, h.advanceClock, []),
      startSphereBake: (_def, size) => makeFakeSphereHandle(size, 1, 5, h.advanceClock, []),
    });

    const loadState: DebugScreenState = {
      ...createInitialDebugState(),
      section: 'stress',
      turningLoadPlaying: true,
      stressCount: 20,
    };

    driver.sync(loadState, true, false, h.cx);
    for (let w = 0; w < 4; w += 1) {
      await h.flushMicrotasks();
      h.fireNextTimer();
      await h.flushMicrotasks();
      h.fireNextTimer();
    }
    await h.flushMicrotasks();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(16);

    const stepLoadAndPromote = async () => {
      const fired = h.fireNextTimer();
      expect(fired?.intervalMs).toBe(16);
      await h.flushMicrotasks();
      const props = driver.viewProps();
      for (const path of props.turningLoadPendingPaths) {
        props.onTurningLoadPendingLoaded(path, h.cx);
      }
    };

    for (let i = 0; i < 200; i += 1) {
      await stepLoadAndPromote();
    }
    const writesBeforeHide = store.loadBatchWrites.length;
    const phaseBeforeHide = store.loadBatchWrites[writesBeforeHide - 1]?.basePhase ?? 0;
    expect(driver.viewProps().turningLoadTelemetry.displayedHz).toBeGreaterThan(45);

    herdrMock.window = () => ({ visible: false });
    h.fireNextTimer();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(250);
    for (let i = 0; i < 24; i += 1) h.fireNextTimer();
    await h.flushMicrotasks();
    expect(store.loadBatchWrites).toHaveLength(writesBeforeHide);

    herdrMock.window = () => ({ visible: true });
    h.fireNextTimer();
    expect(h.activeTimers()).toHaveLength(1);
    expect(h.activeTimers()[0]?.intervalMs).toBe(16);
    expect(driver.viewProps().turningLoadTelemetry.displayedHz).toBe(0);

    await stepLoadAndPromote();
    const firstBatchAfterShow = store.loadBatchWrites[writesBeforeHide];
    const expectedNextPhase = (phaseBeforeHide + 16 / 12000) % 1;
    expect(firstBatchAfterShow?.basePhase).toBeCloseTo(expectedNextPhase, 9);

    for (let i = 0; i < 31; i += 1) {
      await stepLoadAndPromote();
    }
    expect(driver.viewProps().turningLoadTelemetry.displayedHz).toBeGreaterThan(45);
    expect(h.maxConcurrentTimers()).toBe(1);

    driver.close();
    expect(h.activeTimers()).toHaveLength(0);
  });

  test('leaves no surviving timer on Motion off, pause, leaving the screen, or close() whether visible or hidden', async () => {
    const turningState: DebugScreenState = {
      ...createInitialDebugState(),
      section: 'turning',
      turningPlaying: true,
    };
    const pausedTurningState: DebugScreenState = {
      ...turningState,
      turningPlaying: false,
    };

    const startReadyTurning = async (h: ReturnType<typeof makeFakeHarness>) => {
      const driver = new TurningPlanetDriver(makeFakeStore(), () => {}, {
        clock: h.clock,
        startTextureBake: () => makeFakeTextureHandle(1, 5, h.advanceClock, []),
        startSphereBake: (_def, size) => makeFakeSphereHandle(size, 1, 5, h.advanceClock, []),
      });
      driver.sync(turningState, true, false, h.cx);
      await h.flushMicrotasks();
      h.fireNextTimer();
      for (let s = 0; s < 3; s += 1) {
        await h.flushMicrotasks();
        h.fireNextTimer();
      }
      await h.flushMicrotasks();
      expect(h.activeTimers()).toHaveLength(1);
      expect(h.activeTimers()[0]?.intervalMs).toBe(16);
      return driver;
    };

    // 1. Leaving the screen (visible and hidden)
    {
      const h = makeFakeHarness();
      const driver = await startReadyTurning(h);

      driver.sync(turningState, false, false, h.cx);
      expect(h.activeTimers()).toHaveLength(0);

      driver.sync(turningState, true, false, h.cx);
      await h.flushMicrotasks();
      herdrMock.window = () => ({ visible: false });
      h.fireNextTimer();
      expect(h.activeTimers()[0]?.intervalMs).toBe(250);

      driver.sync(turningState, false, false, h.cx);
      expect(h.activeTimers()).toHaveLength(0);

      herdrMock.window = () => ({ visible: true });
      driver.sync(turningState, true, false, h.cx);
      await h.flushMicrotasks();
      herdrMock.window = () => ({ visible: false });
      h.fireNextTimer();
      expect(h.activeTimers()[0]?.intervalMs).toBe(250);

      driver.stop(true);
      expect(h.activeTimers()).toHaveLength(0);
      herdrMock.window = () => ({ visible: true });
    }

    // 2. Pause during turning (visible and hidden)
    {
      const h = makeFakeHarness();
      const driver = await startReadyTurning(h);

      driver.sync(pausedTurningState, true, false, h.cx);
      expect(h.activeTimers()).toHaveLength(0);

      driver.sync(turningState, true, false, h.cx);
      expect(h.activeTimers()[0]?.intervalMs).toBe(16);

      herdrMock.window = () => ({ visible: false });
      h.fireNextTimer();
      expect(h.activeTimers()[0]?.intervalMs).toBe(250);

      driver.sync(pausedTurningState, true, false, h.cx);
      expect(h.activeTimers()).toHaveLength(0);
      herdrMock.window = () => ({ visible: true });
    }

    // 3. Motion off (visible and hidden)
    {
      const h = makeFakeHarness();
      const driver = await startReadyTurning(h);

      driver.sync(turningState, true, true, h.cx);
      expect(h.activeTimers()).toHaveLength(0);

      driver.sync(turningState, true, false, h.cx);
      await h.flushMicrotasks();
      herdrMock.window = () => ({ visible: false });
      h.fireNextTimer();
      expect(h.activeTimers()[0]?.intervalMs).toBe(250);

      driver.sync(turningState, true, true, h.cx);
      expect(h.activeTimers()).toHaveLength(0);
      herdrMock.window = () => ({ visible: true });
    }

    // 4. close() (visible and hidden)
    {
      const h = makeFakeHarness();
      const driver = await startReadyTurning(h);
      herdrMock.window = () => ({ visible: false });
      h.fireNextTimer();
      expect(h.activeTimers()[0]?.intervalMs).toBe(250);

      driver.close();
      expect(h.activeTimers()).toHaveLength(0);
      herdrMock.window = () => ({ visible: true });
    }
  });
});
