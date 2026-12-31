/**
 * Runtime driver for the Debug screen's Turning tab and the 4-world Turning load test.
 * Handles cooperative 5 ms sliced texture baking (`createPlanetBake`), disk-cached texture
 * and sphere reuse via `SvgPlanetAssetStore`, FIFO multi-depth frame pipelining (depth 1..3),
 * honest loaded-vs-displayed rate accounting, and bounded motion-frame cleanup.
 */

import type { AsyncContext, Context, Task } from 'gpui-kit';
import { isChecking, isWindowVisible } from '../io/herdr.ts';
import type { SvgPlanetAssetStore } from '../io/svg-planet-assets.ts';
import type { DebugScreenState } from '../model/body/debug-state.ts';
import { nowPerfMs } from '../model/body/spec.ts';
import {
  BAKED_TEXTURE_WIDTH,
  type BakedPlanetFramePaths,
  type BakedSpherePaths,
  type BakedTexturePaths,
  getSvgPlanetDefinition,
  hashPlanetDefinition,
  type PlanetTextureBakeHandle,
  SVG_LOAD_TEST_SIZE_PX,
  SVG_PLANET_SIZES,
  SVG_PLANET_WORLDS,
  type SvgPlanetDefinition,
  type SvgPlanetSizePx,
  type SvgPlanetWorldId,
  startPlanetTextureBake,
  type TurningLoadTelemetry,
  type TurningTelemetry,
} from '../model/body/svg-planet-adapter.ts';

const TICK_MS = 16;
const BAKE_SLICE_BUDGET_MS = 5;
const BAKE_PROGRESS_NOTIFY_MS = 100;
const RATE_WINDOW_MS = 3000;
const READOUT_REFRESH_MS = 250;
const PENDING_TIMEOUT_MS = 5000;
const LOAD_BATCH_TIMEOUT_MS = 8000;
const LOAD_PERIOD_SEC = 12;

interface PendingTurningFrame {
  readonly path: string;
  readonly requestedMs: number;
  ready: boolean;
}

interface TurningLoadSample {
  readonly tsMs: number;
  readonly waitMs: number;
}

interface ScriptSample {
  readonly tsMs: number;
  readonly scriptMs: number;
}

interface CachedBakeRecord {
  readonly paths: BakedTexturePaths;
  readonly wallMs: number;
  readonly longestSliceMs: number;
  readonly cached: boolean;
}

interface CachedSphereRecord {
  readonly paths: BakedSpherePaths;
  readonly sphereMs: number;
  readonly cached: boolean;
}

interface PendingLoadBatch {
  readonly paths: readonly string[];
  readonly remaining: Set<string>;
  readonly requestedMs: number;
}

export interface TurningViewProps {
  readonly turningDisplayedPaths: Readonly<Record<SvgPlanetSizePx, string | null>>;
  readonly turningPendingPaths: Readonly<Record<SvgPlanetSizePx, readonly string[]>>;
  readonly turningTelemetry: TurningTelemetry;
  readonly turningLoadDisplayedPaths: readonly string[];
  readonly turningLoadPendingPaths: readonly string[];
  readonly turningLoadTelemetry: TurningLoadTelemetry;
  readonly onTurningPendingLoaded: (size: SvgPlanetSizePx, path: string, cx: Context) => void;
  readonly onTurningLoadPendingLoaded: (path: string, cx: Context) => void;
}

/**
 * Coordinates baked planet rotation for both the Turning tab (256/96/32 px with depth 1..3)
 * and the Load test Turning row (1/20/200 32 px planets from 4 shared baked worlds).
 */
export class TurningPlanetDriver {
  private readonly store: SvgPlanetAssetStore;
  private readonly onError: (message: string) => void;

  private readonly bakedTextures = new Map<string, CachedBakeRecord>();
  private readonly bakedSpheres = new Map<string, CachedSphereRecord>();

  private tickTask: Task | null = null;
  private stateSnapshot: DebugScreenState | null = null;
  private activeOnScreen = false;
  private reducedMotion = false;

  // Hero Turning tab state
  private heroWorld: SvgPlanetWorldId | null = null;
  private heroDepth: number = 3;
  private heroSeq = 0;
  private heroBakeJob: PlanetTextureBakeHandle | null = null;
  private heroBakeDef: SvgPlanetDefinition | null = null;
  private heroBakeStartMs = 0;
  private heroBakeWallMs = 0;
  private heroBakeLongestSliceMs = 0;
  private heroBakeProgress = 0;
  private heroBakeCached = false;
  private heroBakeLastNotifyMs = 0;
  private heroBusyIo = false;
  private heroFramePaths: Partial<Record<SvgPlanetSizePx, BakedPlanetFramePaths>> = {};
  private heroDisplayed: Record<SvgPlanetSizePx, string | null> = { 256: null, 96: null, 32: null };
  private heroPending: Record<SvgPlanetSizePx, PendingTurningFrame[]> = {
    256: [],
    96: [],
    32: [],
  };
  private heroEmitInFlight: Record<SvgPlanetSizePx, boolean> = { 256: false, 96: false, 32: false };
  private heroPhaseOriginMs = 0;
  private heroCurrentPhase = 0;
  private heroLastReadoutMs = 0;
  private heroRateStartMs = 0;
  private readonly heroLoadedSamples: Record<SvgPlanetSizePx, TurningLoadSample[]> = {
    256: [],
    96: [],
    32: [],
  };
  private readonly heroDisplayedTs: Record<SvgPlanetSizePx, number[]> = {
    256: [],
    96: [],
    32: [],
  };
  private readonly heroScriptSamples: ScriptSample[] = [];
  private heroTelemetry: TurningTelemetry = createEmptyTurningTelemetry();

  // Load test 4-world Turning state
  private loadSeq = 0;
  private loadCount = 0;
  private loadBakeWorldIndex = 0;
  private loadBakeJob: PlanetTextureBakeHandle | null = null;
  private loadBakeStartMs = 0;
  private loadBakeWallMs = 0;
  private loadBakeLongestSliceMs = 0;
  private loadBakeProgress = 0;
  private loadBakeLastNotifyMs = 0;
  private loadSphereTotalMs = 0;
  private loadBusyIo = false;
  private loadWorldPaths = new Map<SvgPlanetWorldId, BakedPlanetFramePaths>();
  private loadDisplayedPaths: readonly string[] = [];
  private loadPendingBatch: PendingLoadBatch | null = null;
  private loadEmitInFlight = false;
  private loadPhaseOriginMs = 0;
  private loadRateStartMs = 0;
  private loadLastReadoutMs = 0;
  private readonly loadBatchSamples: TurningLoadSample[] = [];
  private readonly loadDisplayedTs: number[] = [];
  private readonly loadScriptSamples: ScriptSample[] = [];
  private loadTelemetry: TurningLoadTelemetry = createEmptyTurningLoadTelemetry();

  constructor(store: SvgPlanetAssetStore, onError: (message: string) => void) {
    this.store = store;
    this.onError = onError;
  }

  /** Synchronizes Turning tab and Turning load-test timers, baking, and cleanup with state. */
  sync(
    state: DebugScreenState,
    activeOnScreen: boolean,
    reducedMotion: boolean,
    cx: Context | AsyncContext,
  ): void {
    this.stateSnapshot = state;
    this.activeOnScreen = activeOnScreen;
    this.reducedMotion = reducedMotion;

    const wantHero =
      activeOnScreen && !isChecking() && state.section === 'turning' && !reducedMotion;
    const wantLoad =
      activeOnScreen &&
      !isChecking() &&
      state.section === 'stress' &&
      state.turningLoadPlaying &&
      !reducedMotion;

    if (!wantHero) {
      this.resetHeroMotion(true);
    } else {
      if (this.heroWorld !== state.svgWorld) {
        this.resetHeroMotion(true);
        this.heroWorld = state.svgWorld;
        this.heroDepth = state.turningPipelineDepth;
        this.beginHeroPrep(state.svgWorld, cx);
      } else if (!state.turningPlaying) {
        this.clearHeroInFlightFrames(true);
      } else {
        if (this.heroDepth !== state.turningPipelineDepth) {
          this.heroDepth = state.turningPipelineDepth;
          this.resetHeroRateWindow();
        }
        if (
          this.heroBakeJob === null &&
          !this.heroBusyIo &&
          this.heroFramePaths[256] === undefined
        ) {
          this.beginHeroPrep(state.svgWorld, cx);
        } else if (this.heroRateStartMs === 0 && this.heroFramePaths[256] !== undefined) {
          this.heroPhaseOriginMs = nowPerfMs();
          this.heroRateStartMs = this.heroPhaseOriginMs;
        }
      }
    }

    if (!wantLoad) {
      this.resetLoadMotion(true);
    } else if (this.loadCount !== state.stressCount || this.loadWorldPaths.size === 0) {
      const needBake = this.loadWorldPaths.size < SVG_PLANET_WORLDS.length;
      if (this.loadCount !== state.stressCount) {
        this.clearLoadFrames(true);
        this.loadCount = state.stressCount;
      }
      if (needBake && this.loadBakeJob === null && !this.loadBusyIo) {
        this.beginLoadPrep(cx);
      }
    }

    const needTick =
      isWindowVisible() &&
      ((wantHero && (state.turningPlaying || this.heroBakeJob !== null)) || wantLoad);

    if (needTick && this.tickTask === null) {
      this.tickTask = cx.timer.every(TICK_MS, (timerCx) => this.onTick(timerCx));
    } else if (!needTick && this.tickTask !== null) {
      this.tickTask.cancel();
      this.tickTask = null;
    }

    this.publishHeroTelemetry(true);
    this.publishLoadTelemetry(true);
  }

  /** Stops all timers and cleans up motion frame SVGs while preserving baked PNGs on disk. */
  stop(cleanupFiles: boolean): void {
    this.activeOnScreen = false;
    if (this.tickTask !== null) {
      this.tickTask.cancel();
      this.tickTask = null;
    }
    this.resetHeroMotion(cleanupFiles);
    this.resetLoadMotion(cleanupFiles);
  }

  /** Tears down all timers and removes all temporary motion frames on view close. */
  close(): void {
    this.heroSeq += 1;
    this.loadSeq += 1;
    this.stop(true);
  }

  /** Returns the current view props for `renderDebugTab`. */
  viewProps(): TurningViewProps {
    return {
      turningDisplayedPaths: this.heroDisplayed,
      turningPendingPaths: {
        256: this.heroPending[256].map((p) => p.path),
        96: this.heroPending[96].map((p) => p.path),
        32: this.heroPending[32].map((p) => p.path),
      },
      turningTelemetry: this.heroTelemetry,
      turningLoadDisplayedPaths: this.loadDisplayedPaths,
      turningLoadPendingPaths: this.loadPendingBatch?.paths ?? [],
      turningLoadTelemetry: this.loadTelemetry,
      onTurningPendingLoaded: (size, path, cx) => this.handleHeroPendingLoaded(size, path, cx),
      onTurningLoadPendingLoaded: (path, cx) => this.handleLoadPendingLoaded(path, cx),
    };
  }

  private beginHeroPrep(world: SvgPlanetWorldId, cx: Context | AsyncContext): void {
    const seq = ++this.heroSeq;
    const def = getSvgPlanetDefinition(world);
    const hash = hashPlanetDefinition(def);
    this.heroBusyIo = true;
    this.heroBakeJob = null;
    this.heroBakeDef = def;
    this.heroBakeProgress = 0;
    this.heroBakeWallMs = 0;
    this.heroBakeLongestSliceMs = 0;
    this.heroBakeCached = false;
    this.heroFramePaths = {};

    cx.spawn(async (asyncCx) => {
      try {
        let texRecord = this.bakedTextures.get(hash);
        if (texRecord === undefined) {
          const onDisk = await this.store.probeBakedTextures(def);
          if (seq !== this.heroSeq) return;
          if (onDisk !== null) {
            texRecord = { paths: onDisk, wallMs: 0, longestSliceMs: 0, cached: true };
            this.bakedTextures.set(hash, texRecord);
          }
        }
        if (texRecord !== undefined) {
          this.heroBakeCached = texRecord.cached;
          this.heroBakeWallMs = texRecord.wallMs;
          this.heroBakeLongestSliceMs = texRecord.longestSliceMs;
          this.heroBakeProgress = 1;
          await this.prepareHeroSpheres(seq, def, hash, texRecord.paths, asyncCx);
          return;
        }
        // Start cooperative 5 ms sliced bake on the 16 ms timer.
        this.heroBakeStartMs = nowPerfMs();
        this.heroBakeLastNotifyMs = this.heroBakeStartMs;
        this.heroBakeJob = startPlanetTextureBake(def, BAKED_TEXTURE_WIDTH);
        this.heroBusyIo = false;
        this.publishHeroTelemetry(true);
        asyncCx.notify();
      } catch (err) {
        if (seq !== this.heroSeq) return;
        this.heroBusyIo = false;
        this.onError(`Turning bake setup failed: ${String(err)}`);
        asyncCx.notify();
      }
    });
  }

  private async prepareHeroSpheres(
    seq: number,
    def: SvgPlanetDefinition,
    hash: string,
    texPaths: BakedTexturePaths,
    asyncCx: AsyncContext,
  ): Promise<void> {
    const nextFramePaths: Partial<Record<SvgPlanetSizePx, BakedPlanetFramePaths>> = {};
    for (const size of SVG_PLANET_SIZES) {
      await asyncCx.sleep(1);
      if (seq !== this.heroSeq) return;
      const key = `${hash}-${size}`;
      let sphereRec = this.bakedSpheres.get(key);
      if (sphereRec === undefined) {
        const ensured = await this.store.ensureBakedSphere(
          def,
          size,
          () => asyncCx.sleep(1),
          BAKE_SLICE_BUDGET_MS,
        );
        if (seq !== this.heroSeq || ensured === null) return;
        this.heroBakeLongestSliceMs = Math.max(this.heroBakeLongestSliceMs, ensured.longestSliceMs);
        sphereRec = ensured;
        this.bakedSpheres.set(key, sphereRec);
      }
      nextFramePaths[size] = { ...texPaths, ...sphereRec.paths };
    }
    if (seq !== this.heroSeq) return;
    this.heroFramePaths = nextFramePaths;
    this.heroBusyIo = false;
    this.heroPhaseOriginMs = nowPerfMs();
    this.heroRateStartMs = this.heroPhaseOriginMs;
    this.publishHeroTelemetry(true);
    asyncCx.notify();
  }

  private beginLoadPrep(cx: Context | AsyncContext): void {
    const seq = ++this.loadSeq;
    this.loadBusyIo = true;
    this.loadBakeWorldIndex = 0;
    this.loadBakeJob = null;
    this.loadBakeProgress = 0;
    this.loadBakeWallMs = 0;
    this.loadBakeLongestSliceMs = 0;
    this.loadSphereTotalMs = 0;
    this.advanceLoadPrepWorld(seq, cx);
  }

  private advanceLoadPrepWorld(seq: number, cx: Context | AsyncContext): void {
    if (seq !== this.loadSeq) return;
    if (this.loadBakeWorldIndex >= SVG_PLANET_WORLDS.length) {
      this.loadBusyIo = false;
      this.loadPhaseOriginMs = nowPerfMs();
      this.loadRateStartMs = this.loadPhaseOriginMs;
      this.publishLoadTelemetry(true);
      cx.notify();
      return;
    }
    const def = SVG_PLANET_WORLDS[this.loadBakeWorldIndex];
    if (def === undefined) return;
    const hash = hashPlanetDefinition(def);
    this.loadBusyIo = true;

    cx.spawn(async (asyncCx) => {
      try {
        let texRec = this.bakedTextures.get(hash);
        if (texRec === undefined) {
          const onDisk = await this.store.probeBakedTextures(def);
          if (seq !== this.loadSeq) return;
          if (onDisk !== null) {
            texRec = { paths: onDisk, wallMs: 0, longestSliceMs: 0, cached: true };
            this.bakedTextures.set(hash, texRec);
          }
        }
        if (texRec !== undefined) {
          await this.finishLoadWorldSphere(seq, def, hash, texRec.paths, asyncCx);
          return;
        }
        this.loadBakeStartMs = nowPerfMs();
        this.loadBakeLastNotifyMs = this.loadBakeStartMs;
        this.loadBakeProgress = 0;
        this.loadBakeJob = startPlanetTextureBake(def, BAKED_TEXTURE_WIDTH);
        this.loadBusyIo = false;
        this.publishLoadTelemetry(true);
        asyncCx.notify();
      } catch (err) {
        if (seq !== this.loadSeq) return;
        this.loadBusyIo = false;
        this.onError(`Turning load test bake failed: ${String(err)}`);
        asyncCx.notify();
      }
    });
  }

  private async finishLoadWorldSphere(
    seq: number,
    def: SvgPlanetDefinition,
    hash: string,
    texPaths: BakedTexturePaths,
    asyncCx: AsyncContext,
  ): Promise<void> {
    await asyncCx.sleep(1);
    if (seq !== this.loadSeq) return;
    const key = `${hash}-${SVG_LOAD_TEST_SIZE_PX}`;
    let sphereRec = this.bakedSpheres.get(key);
    if (sphereRec === undefined) {
      const ensured = await this.store.ensureBakedSphere(
        def,
        SVG_LOAD_TEST_SIZE_PX,
        () => asyncCx.sleep(1),
        BAKE_SLICE_BUDGET_MS,
      );
      if (seq !== this.loadSeq || ensured === null) return;
      this.loadBakeLongestSliceMs = Math.max(this.loadBakeLongestSliceMs, ensured.longestSliceMs);
      sphereRec = ensured;
      this.bakedSpheres.set(key, sphereRec);
    }
    this.loadSphereTotalMs += sphereRec.sphereMs;
    this.loadWorldPaths.set(def.world, { ...texPaths, ...sphereRec.paths });
    this.loadBakeWorldIndex += 1;
    this.loadBakeProgress = 0;
    this.publishLoadTelemetry(true);
    this.advanceLoadPrepWorld(seq, asyncCx);
  }

  private onTick(cx: Context): void {
    const state = this.stateSnapshot;
    if (!this.activeOnScreen || this.reducedMotion || !isWindowVisible() || state === null) {
      return;
    }
    if (state.section === 'turning') {
      this.tickHero(state, cx);
    } else if (state.section === 'stress' && state.turningLoadPlaying) {
      this.tickLoad(state, cx);
    }
  }

  private tickHero(state: DebugScreenState, cx: Context): void {
    if (this.heroBusyIo) return;

    // 1. Advance cooperative 5 ms texture bake slice if active.
    if (this.heroBakeJob !== null && this.heroBakeDef !== null) {
      const t0 = nowPerfMs();
      const step = this.heroBakeJob.step(BAKE_SLICE_BUDGET_MS);
      const sliceMs = nowPerfMs() - t0;
      this.heroBakeLongestSliceMs = Math.max(this.heroBakeLongestSliceMs, sliceMs);
      this.heroBakeWallMs = nowPerfMs() - this.heroBakeStartMs;
      this.heroBakeProgress = step.progress;

      if (step.done) {
        const result = this.heroBakeJob.result();
        const def = this.heroBakeDef;
        const hash = hashPlanetDefinition(def);
        const wallMs = this.heroBakeWallMs;
        const longestSliceMs = this.heroBakeLongestSliceMs;
        const seq = this.heroSeq;
        this.heroBakeJob = null;
        this.heroBusyIo = true;
        this.publishHeroTelemetry(true);
        cx.notify();

        cx.spawn(async (asyncCx) => {
          try {
            const saved = await this.store.saveBakedTextures(def, result);
            if (seq !== this.heroSeq || saved === null) return;
            this.bakedTextures.set(hash, { paths: saved, wallMs, longestSliceMs, cached: false });
            await this.prepareHeroSpheres(seq, def, hash, saved, asyncCx);
          } catch (err) {
            if (seq !== this.heroSeq) return;
            this.heroBusyIo = false;
            this.onError(`Saving baked textures failed: ${String(err)}`);
            asyncCx.notify();
          }
        });
        return;
      }

      const now = nowPerfMs();
      if (now - this.heroBakeLastNotifyMs >= BAKE_PROGRESS_NOTIFY_MS) {
        this.heroBakeLastNotifyMs = now;
        this.publishHeroTelemetry(true);
        cx.notify();
      }
      return;
    }

    if (!state.turningPlaying) return;

    // 2. Emit up to 1 pending frame per size per 16 ms tick, capped by turningPipelineDepth.
    const now = nowPerfMs();
    const periodMs = Math.max(1000, state.turningPeriodSec * 1000);
    const phase = ((((now - this.heroPhaseOriginMs) / periodMs) % 1) + 1) % 1;
    this.heroCurrentPhase = phase;
    const def = getSvgPlanetDefinition(state.svgWorld);
    const depth = state.turningPipelineDepth;

    for (const size of SVG_PLANET_SIZES) {
      const framePaths = this.heroFramePaths[size];
      if (framePaths === undefined) continue;
      const queue = this.heroPending[size];
      while (queue.length > 0 && now - (queue[0]?.requestedMs ?? now) > PENDING_TIMEOUT_MS) {
        const dropped = queue.shift();
        if (dropped !== undefined) this.store.unlinkTurningFrame(dropped.path);
      }
      if (this.heroEmitInFlight[size] || queue.length >= depth) continue;
      this.emitHeroFrame(def, size, phase, framePaths, cx);
    }

    if (now - this.heroLastReadoutMs >= READOUT_REFRESH_MS) {
      this.publishHeroTelemetry(false);
      cx.notify();
    }
  }

  private emitHeroFrame(
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
    phase: number,
    paths: BakedPlanetFramePaths,
    cx: Context,
  ): void {
    const seq = this.heroSeq;
    this.heroEmitInFlight[size] = true;
    cx.spawn(async (asyncCx) => {
      try {
        const written = await this.store.writeTurningFrame(def, phase, size, paths);
        if (seq !== this.heroSeq || !this.activeOnScreen) {
          if (written !== null) this.store.unlinkTurningFrame(written.path);
          return;
        }
        if (written !== null) {
          const now = nowPerfMs();
          this.heroScriptSamples.push({ tsMs: now, scriptMs: written.generateMs });
          this.heroPending[size].push({
            path: written.path,
            requestedMs: now,
            ready: false,
          });
          this.publishHeroTelemetry(false);
          asyncCx.notify();
        }
      } catch (err) {
        if (seq !== this.heroSeq) return;
        this.onError(`Turning frame write failed: ${String(err)}`);
        asyncCx.notify();
      } finally {
        this.heroEmitInFlight[size] = false;
      }
    });
  }

  private handleHeroPendingLoaded(size: SvgPlanetSizePx, path: string, cx: Context): void {
    const queue = this.heroPending[size];
    const idx = queue.findIndex((entry) => entry.path === path);
    if (idx === -1) return;
    const item = queue[idx];
    if (item === undefined || item.ready) return;

    const now = nowPerfMs();
    item.ready = true;
    this.heroLoadedSamples[size].push({
      tsMs: now,
      waitMs: Math.max(0, now - item.requestedMs),
    });

    // Promote in strict FIFO order; coalesce consecutive already-ready items into one display update.
    let promoted: PendingTurningFrame | null = null;
    while (queue.length > 0 && queue[0]?.ready) {
      const next = queue.shift();
      if (next !== undefined) {
        if (promoted !== null) {
          this.store.unlinkTurningFrame(promoted.path);
        }
        promoted = next;
      }
    }

    if (promoted !== null) {
      const prev = this.heroDisplayed[size];
      this.heroDisplayed[size] = promoted.path;
      if (prev !== null && prev !== promoted.path) {
        this.store.unlinkTurningFrame(prev);
      }
      this.heroDisplayedTs[size].push(now);
      this.publishHeroTelemetry(false);
      cx.notify();
    }
  }

  private tickLoad(state: DebugScreenState, cx: Context): void {
    if (this.loadBusyIo) return;

    // 1. Advance cooperative 5 ms bake slice for the current shared world.
    if (this.loadBakeJob !== null) {
      const def = SVG_PLANET_WORLDS[this.loadBakeWorldIndex];
      if (def === undefined) {
        this.loadBakeJob = null;
        return;
      }
      const t0 = nowPerfMs();
      const step = this.loadBakeJob.step(BAKE_SLICE_BUDGET_MS);
      const sliceMs = nowPerfMs() - t0;
      this.loadBakeLongestSliceMs = Math.max(this.loadBakeLongestSliceMs, sliceMs);
      this.loadBakeProgress = step.progress;

      if (step.done) {
        const result = this.loadBakeJob.result();
        const wallMs = nowPerfMs() - this.loadBakeStartMs;
        this.loadBakeWallMs += wallMs;
        const hash = hashPlanetDefinition(def);
        const seq = this.loadSeq;
        this.loadBakeJob = null;
        this.loadBusyIo = true;
        this.publishLoadTelemetry(true);
        cx.notify();

        cx.spawn(async (asyncCx) => {
          try {
            const saved = await this.store.saveBakedTextures(def, result);
            if (seq !== this.loadSeq || saved === null) return;
            this.bakedTextures.set(hash, {
              paths: saved,
              wallMs,
              longestSliceMs: this.loadBakeLongestSliceMs,
              cached: false,
            });
            await this.finishLoadWorldSphere(seq, def, hash, saved, asyncCx);
          } catch (err) {
            if (seq !== this.loadSeq) return;
            this.loadBusyIo = false;
            this.onError(`Saving load-test baked textures failed: ${String(err)}`);
            asyncCx.notify();
          }
        });
        return;
      }

      const now = nowPerfMs();
      if (now - this.loadBakeLastNotifyMs >= BAKE_PROGRESS_NOTIFY_MS) {
        this.loadBakeLastNotifyMs = now;
        this.publishLoadTelemetry(true);
        cx.notify();
      }
      return;
    }

    if (this.loadWorldPaths.size < SVG_PLANET_WORLDS.length) return;

    const now = nowPerfMs();
    if (
      this.loadPendingBatch !== null &&
      now - this.loadPendingBatch.requestedMs > LOAD_BATCH_TIMEOUT_MS
    ) {
      this.promotePendingLoadBatch(now, cx);
    }

    if (this.loadPendingBatch !== null || this.loadEmitInFlight) {
      if (now - this.loadLastReadoutMs >= READOUT_REFRESH_MS) {
        this.publishLoadTelemetry(false);
        cx.notify();
      }
      return;
    }

    const count = state.stressCount;
    const basePhase = ((((now - this.loadPhaseOriginMs) / (LOAD_PERIOD_SEC * 1000)) % 1) + 1) % 1;
    const items: {
      readonly def: SvgPlanetDefinition;
      readonly phase: number;
      readonly paths: BakedPlanetFramePaths;
    }[] = [];

    for (let i = 0; i < count; i += 1) {
      const def = SVG_PLANET_WORLDS[i % SVG_PLANET_WORLDS.length];
      if (def === undefined) continue;
      const paths = this.loadWorldPaths.get(def.world);
      if (paths === undefined) continue;
      const phase = (basePhase + i / Math.max(1, count)) % 1;
      items.push({ def, phase, paths });
    }

    const seq = this.loadSeq;
    this.loadEmitInFlight = true;
    cx.spawn(async (asyncCx) => {
      try {
        const batch = await this.store.writeTurningLoadBatch(items, SVG_LOAD_TEST_SIZE_PX, () =>
          asyncCx.sleep(1),
        );
        if (seq !== this.loadSeq || !this.activeOnScreen) {
          if (batch !== null) this.store.unlinkTurningLoadPaths(batch.paths);
          return;
        }
        if (batch !== null) {
          const ts = nowPerfMs();
          this.loadScriptSamples.push({ tsMs: ts, scriptMs: batch.generateMs });
          this.loadPendingBatch = {
            paths: batch.paths,
            remaining: new Set(batch.paths),
            requestedMs: ts,
          };
          this.publishLoadTelemetry(false);
          asyncCx.notify();
        }
      } catch (err) {
        if (seq !== this.loadSeq) return;
        this.onError(`Turning load batch failed: ${String(err)}`);
        asyncCx.notify();
      } finally {
        this.loadEmitInFlight = false;
      }
    });
  }

  private handleLoadPendingLoaded(path: string, cx: Context): void {
    const batch = this.loadPendingBatch;
    if (batch === null || !batch.remaining.has(path)) return;
    batch.remaining.delete(path);
    if (batch.remaining.size === 0) {
      this.promotePendingLoadBatch(nowPerfMs(), cx);
    }
  }

  private promotePendingLoadBatch(now: number, cx: Context): void {
    const batch = this.loadPendingBatch;
    if (batch === null) return;
    this.loadPendingBatch = null;
    const prev = this.loadDisplayedPaths;
    this.loadDisplayedPaths = batch.paths;
    if (prev.length > 0) {
      this.store.unlinkTurningLoadPaths(prev);
    }
    this.loadBatchSamples.push({
      tsMs: now,
      waitMs: Math.max(0, now - batch.requestedMs),
    });
    this.loadDisplayedTs.push(now);
    this.publishLoadTelemetry(false);
    cx.notify();
  }

  private publishHeroTelemetry(force: boolean): void {
    const now = nowPerfMs();
    if (!force && now - this.heroLastReadoutMs < READOUT_REFRESH_MS) return;
    this.heroLastReadoutMs = now;

    const cutoff = now - RATE_WINDOW_MS;
    pruneSamples(this.heroScriptSamples, cutoff);
    const scriptAvg =
      this.heroScriptSamples.length > 0
        ? this.heroScriptSamples.reduce((acc, s) => acc + s.scriptMs, 0) /
          this.heroScriptSamples.length
        : 0;

    const elapsedMs = this.heroRateStartMs > 0 ? now - this.heroRateStartMs : 0;
    const windowSec = Math.max(0.5, Math.min(RATE_WINDOW_MS, elapsedMs)) / 1000;
    const def = this.heroWorld !== null ? getSvgPlanetDefinition(this.heroWorld) : null;
    const hash = def !== null ? hashPlanetDefinition(def) : '';

    const perSize = {} as Record<SvgPlanetSizePx, TurningTelemetry['perSize'][SvgPlanetSizePx]>;
    for (const size of SVG_PLANET_SIZES) {
      const loaded = this.heroLoadedSamples[size];
      const displayed = this.heroDisplayedTs[size];
      pruneSamples(loaded, cutoff);
      pruneTimestamps(displayed, cutoff);
      const waitAvg =
        loaded.length > 0 ? loaded.reduce((acc, s) => acc + s.waitMs, 0) / loaded.length : 0;
      const sphereRec = hash.length > 0 ? this.bakedSpheres.get(`${hash}-${size}`) : undefined;
      perSize[size] = {
        loadedHz: elapsedMs > 0 ? loaded.length / windowSec : 0,
        displayedHz: elapsedMs > 0 ? displayed.length / windowSec : 0,
        rasterWaitMs: waitAvg,
        sphereMs: sphereRec?.sphereMs ?? 0,
        sphereCached: sphereRec?.cached ?? false,
      };
    }

    this.heroTelemetry = {
      bakeWallMs: this.heroBakeWallMs,
      bakeLongestSliceMs: this.heroBakeLongestSliceMs,
      bakeCached: this.heroBakeCached,
      bakeProgress: this.heroBakeProgress,
      baking: this.heroBakeJob !== null,
      frameScriptMs: scriptAvg,
      filesOnDisk: this.store.diskFileCount(),
      phase: this.heroCurrentPhase,
      perSize,
    };
  }

  private publishLoadTelemetry(force: boolean): void {
    const now = nowPerfMs();
    if (!force && now - this.loadLastReadoutMs < READOUT_REFRESH_MS) return;
    this.loadLastReadoutMs = now;

    const cutoff = now - RATE_WINDOW_MS;
    pruneSamples(this.loadBatchSamples, cutoff);
    pruneSamples(this.loadScriptSamples, cutoff);
    pruneTimestamps(this.loadDisplayedTs, cutoff);

    const elapsedMs = this.loadRateStartMs > 0 ? now - this.loadRateStartMs : 0;
    const windowSec = Math.max(0.5, Math.min(RATE_WINDOW_MS, elapsedMs)) / 1000;
    const scriptAvg =
      this.loadScriptSamples.length > 0
        ? this.loadScriptSamples.reduce((acc, s) => acc + s.scriptMs, 0) /
          this.loadScriptSamples.length
        : 0;
    const waitAvg =
      this.loadBatchSamples.length > 0
        ? this.loadBatchSamples.reduce((acc, s) => acc + s.waitMs, 0) / this.loadBatchSamples.length
        : 0;
    const currentDef = SVG_PLANET_WORLDS[this.loadBakeWorldIndex];

    this.loadTelemetry = {
      active: this.stateSnapshot?.turningLoadPlaying ?? false,
      bakingWorldIndex: this.loadBakeWorldIndex,
      bakingWorldLabel: currentDef?.label ?? '',
      totalWorlds: SVG_PLANET_WORLDS.length,
      bakeProgress: this.loadBakeProgress,
      bakeWallMs: this.loadBakeWallMs,
      bakeLongestSliceMs: this.loadBakeLongestSliceMs,
      sphereMs: this.loadSphereTotalMs,
      scriptMs: scriptAvg,
      loadedHz: elapsedMs > 0 ? this.loadBatchSamples.length / windowSec : 0,
      displayedHz: elapsedMs > 0 ? this.loadDisplayedTs.length / windowSec : 0,
      rasterWaitMs: waitAvg,
      filesOnDisk: this.store.diskFileCount(),
    };
  }

  private resetHeroRateWindow(): void {
    this.heroRateStartMs = nowPerfMs();
    this.heroScriptSamples.length = 0;
    for (const size of SVG_PLANET_SIZES) {
      this.heroLoadedSamples[size].length = 0;
      this.heroDisplayedTs[size].length = 0;
    }
  }

  private clearHeroInFlightFrames(cleanupFiles: boolean): void {
    this.heroRateStartMs = 0;
    this.heroScriptSamples.length = 0;
    for (const size of SVG_PLANET_SIZES) {
      this.heroDisplayed[size] = null;
      this.heroPending[size] = [];
      this.heroEmitInFlight[size] = false;
      this.heroLoadedSamples[size].length = 0;
      this.heroDisplayedTs[size].length = 0;
    }
    if (cleanupFiles) {
      this.store.cleanupTurningFrames();
    }
  }

  private resetHeroMotion(cleanupFiles: boolean): void {
    this.heroSeq += 1;
    this.heroWorld = null;
    this.heroBakeJob = null;
    this.heroBakeDef = null;
    this.heroBusyIo = false;
    this.heroFramePaths = {};
    this.clearHeroInFlightFrames(cleanupFiles);
  }

  private clearLoadFrames(cleanupFiles: boolean): void {
    this.loadDisplayedPaths = [];
    this.loadPendingBatch = null;
    this.loadEmitInFlight = false;
    this.loadRateStartMs = 0;
    this.loadBatchSamples.length = 0;
    this.loadDisplayedTs.length = 0;
    this.loadScriptSamples.length = 0;
    if (cleanupFiles) {
      this.store.cleanupTurningLoadFrames();
    }
  }

  private resetLoadMotion(cleanupFiles: boolean): void {
    this.loadSeq += 1;
    this.loadBakeJob = null;
    this.loadBusyIo = false;
    this.loadBakeWorldIndex = 0;
    this.loadBakeProgress = 0;
    this.clearLoadFrames(cleanupFiles);
  }
}

function pruneSamples(samples: { readonly tsMs: number }[], cutoffMs: number): void {
  while (samples.length > 0 && (samples[0]?.tsMs ?? cutoffMs) < cutoffMs) {
    samples.shift();
  }
}

function pruneTimestamps(list: number[], cutoffMs: number): void {
  while (list.length > 0 && (list[0] ?? cutoffMs) < cutoffMs) {
    list.shift();
  }
}

function createEmptyTurningTelemetry(): TurningTelemetry {
  return {
    bakeWallMs: 0,
    bakeLongestSliceMs: 0,
    bakeCached: false,
    bakeProgress: 0,
    baking: false,
    frameScriptMs: 0,
    filesOnDisk: 0,
    phase: 0,
    perSize: {
      256: { loadedHz: 0, displayedHz: 0, rasterWaitMs: 0, sphereMs: 0, sphereCached: false },
      96: { loadedHz: 0, displayedHz: 0, rasterWaitMs: 0, sphereMs: 0, sphereCached: false },
      32: { loadedHz: 0, displayedHz: 0, rasterWaitMs: 0, sphereMs: 0, sphereCached: false },
    },
  };
}

function createEmptyTurningLoadTelemetry(): TurningLoadTelemetry {
  return {
    active: false,
    bakingWorldIndex: 0,
    bakingWorldLabel: '',
    totalWorlds: SVG_PLANET_WORLDS.length,
    bakeProgress: 0,
    bakeWallMs: 0,
    bakeLongestSliceMs: 0,
    sphereMs: 0,
    scriptMs: 0,
    loadedHz: 0,
    displayedHz: 0,
    rasterWaitMs: 0,
    filesOnDisk: 0,
  };
}
