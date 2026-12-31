import { fps_monitor } from 'gpui-fps';
import type { AsyncContext, Context, NativeElement, Task } from 'gpui-kit';
import { GeneratedBodyAssetStore } from '../io/body-assets.ts';
import { isChecking, isWindowVisible } from '../io/herdr.ts';
import { SvgPlanetAssetStore } from '../io/svg-planet-assets.ts';
import {
  createInitialDebugState,
  type DebugAction,
  type DebugScreenState,
  needsLiveMapRegen,
  needsLiveTimerSync,
  needsSurfaceRegen,
  needsSvgWeatherTimerSync,
  needsTurningTimerSync,
  reduceDebugState,
} from '../model/body/debug-state.ts';
import {
  buildSurfaceDiffuseMapAsync,
  createLiveSurfaceLayer,
  createPamFrameBuffer,
  LIVE_SURFACE_TILT_X,
  LIVE_SURFACE_TILT_Z,
  type PamFrameBuffer,
  renderLiveSphereSurfaceFrame,
} from '../model/body/live-sphere.ts';
import type { EquirectangularDiffuseMap } from '../model/body/onion.ts';
import {
  GENERATED_BIOMES,
  type GeneratedBodyBiome,
  type GeneratedBodyBundle,
  type LiveSphereSizePx,
  nowPerfMs,
} from '../model/body/spec.ts';
import {
  buildSvgLoadTestDefinitions,
  DEFAULT_SVG_WEATHER_RATES,
  getSvgPlanetDefinition,
  pingPongWeatherTime,
  SVG_LOAD_TEST_SIZE_PX,
  SVG_PLANET_SIZES,
  type SvgPlanetAssetEntry,
  type SvgPlanetLoadTestResult,
  type SvgPlanetSizePx,
  type SvgPlanetWorldId,
  type SvgSeededPageResult,
  type SvgWeatherTelemetry,
} from '../model/body/svg-planet-adapter.ts';
import { buildDistinctLoadTestDefinitions, buildSeededWorldPage } from '../model/body/world-for.ts';
import type { UiTokens } from '../ui/tokens.ts';
import { renderDebugTab } from '../views/debug/index.ts';
import type {
  LiveSphereGridSlot,
  LiveSphereTelemetry,
} from '../views/debug/parts/live-sphere-stage.ts';
import { TurningPlanetDriver } from './turning-driver.ts';

const STRESS_SURFACE_COUNT = 10;
const STRESS_SURFACE_SEED_BASE = 100;
const STRESS_SURFACE_SEED_STEP = 37;
const STRESS_SURFACE_SIZE_PX = 32;
const LIVE_STRESS_TILE_PX: LiveSphereSizePx = 32;
const LIVE_SPIN_RAD_PER_SEC = 0.52;
const LIVE_STRESS_PHASE_STEP_RAD = 0.71;
const ROLLING_WINDOW_MS = 500;
const SVG_RATE_WINDOW_MS = 3000;
const SVG_SCHEDULER_TICK_MS = 50;
const SVG_PENDING_TIMEOUT_MS = 3500;
const READOUT_REFRESH_MS = 333;

interface SvgGenSample {
  readonly tsMs: number;
  readonly genMs: number;
  readonly writeMs: number;
}

interface SvgDeliverySample {
  readonly tsMs: number;
  readonly rasterWaitMs: number;
}

interface PendingSvgLoad {
  readonly path: string;
  readonly emittedAtMs: number;
}

interface LiveFrameSample {
  readonly tsMs: number;
  readonly scriptMs: number;
  readonly writeMs: number;
  readonly bytes: number;
}

const EMPTY_LIVE_TELEMETRY: LiveSphereTelemetry = {
  scriptMs: 0,
  writeMs: 0,
  achievedFps: 0,
  bytesPerSec: 0,
  activePixels: 0,
  frameBytes: 0,
  mapBuildMs: 0,
  mapBytes: 0,
  mapVersion: 1,
  framesRendered: 0,
  displayAngleDeg: 26,
};

/**
 * Owns Debug screen state, sequence-guarded async procedural body asset generation,
 * and the Live sphere equirectangular diffuse-map renderer + idle-free repaint timer.
 */
export class DebugController {
  private state: DebugScreenState = createInitialDebugState();
  private readonly bodyAssetStore = new GeneratedBodyAssetStore();
  private readonly svgPlanetStore = new SvgPlanetAssetStore();
  private readonly turningDriver = new TurningPlanetDriver(this.svgPlanetStore, (msg) => {
    this.error = msg;
  });
  private svgPlanets: Readonly<Record<SvgPlanetSizePx, SvgPlanetAssetEntry>> | null = null;
  private svgLoadedWorld: SvgPlanetWorldId | null = null;
  private svgDisplayed: Record<SvgPlanetSizePx, string | null> = { 256: null, 96: null, 32: null };
  private svgPending: Record<SvgPlanetSizePx, PendingSvgLoad | null> = {
    256: null,
    96: null,
    32: null,
  };
  private svgEmitInFlight: Record<SvgPlanetSizePx, boolean> = { 256: false, 96: false, 32: false };
  private svgLastEmitMs: Record<SvgPlanetSizePx, number> = { 256: 0, 96: 0, 32: 0 };
  private readonly svgDeliveredSamples: Record<SvgPlanetSizePx, SvgDeliverySample[]> = {
    256: [],
    96: [],
    32: [],
  };
  private readonly svgGenSamples: SvgGenSample[] = [];
  private svgWeatherTask: Task | null = null;
  private svgWeatherStartMs = 0;
  private svgWeatherLastTickMs = 0;
  private svgWeatherElapsedSec = 0;
  private svgLastReadoutMs = 0;
  private svgTelemetry: SvgWeatherTelemetry = createEmptySvgTelemetry();
  private svgSeededPage: SvgSeededPageResult | null = null;
  private svgSeededPageRequestedStart: number | null = null;
  private svgSeededSeq = 0;
  private svgLoadTest: SvgPlanetLoadTestResult | null = null;
  private svgHeroSeq = 0;
  private svgLoadSeq = 0;
  private bundle: GeneratedBodyBundle | null = null;
  private stressPaths: readonly string[] = [];
  private loading = false;
  private error: string | null = null;
  private requestSeq = 0;

  private liveMap: EquirectangularDiffuseMap | null = null;
  private liveMapKey: string | null = null;
  private liveMapBuilding = false;
  private liveMapRequestSeq = 0;
  private liveFlatMapPath: string | null = null;
  private liveGlowOverlayPath: string | null = null;
  private liveGlowOverlayKey: string | null = null;
  private liveCurrFramePath: string | null = null;
  private livePrevFramePath: string | null = null;
  private liveFrameBuf: PamFrameBuffer | null = null;
  private readonly liveStressMaps = new Map<GeneratedBodyBiome, EquirectangularDiffuseMap>();
  private readonly liveStressGlows = new Map<GeneratedBodyBiome, string>();
  private liveStressMapsSeed: number | null = null;
  private liveStressBufs: PamFrameBuffer[] = [];
  private liveStressSlots: LiveSphereGridSlot[] = [];
  private liveFrameInFlight = false;
  private liveTickTask: Task | null = null;
  private liveLastTickMs = 0;
  private liveLastReadoutMs = 0;
  private liveFramesTotal = 0;
  private readonly liveSamples: LiveFrameSample[] = [];
  private liveTelemetry: LiveSphereTelemetry = EMPTY_LIVE_TELEMETRY;

  private activeOnScreen = false;
  private reducedMotion = false;

  /** True when the native FPS HUD (and shell render-time meter) is enabled across screens. */
  isFpsHudEnabled(): boolean {
    return this.state.showFps;
  }

  /** Builds the native host FPS monitor element (kept in runtime/ to satisfy view import rules). */
  renderFpsMonitor(): NativeElement {
    return fps_monitor();
  }

  ensureReady(cx: Context | AsyncContext): void {
    this.activeOnScreen = true;
    if (this.svgPlanets === null || this.svgLoadedWorld !== this.state.svgWorld) {
      this.ensureSvgHeroReady(cx);
    }
    if (this.svgSeededPageRequestedStart !== this.state.svgSeedPageStart) {
      this.ensureSvgSeededPageReady(cx);
    }
    if (
      this.svgLoadTest === null ||
      this.svgLoadTest.entries.length !== this.state.stressCount ||
      this.svgLoadTest.mode !== this.state.svgLoadMode
    ) {
      this.ensureSvgLoadTestReady(cx);
    }
    if (this.bundle === null && !this.loading) {
      this.triggerRegen(cx);
    }
    if (this.state.section === 'svg-planet') {
      this.syncSvgWeatherTimer(cx);
    }
    if (this.state.section === 'live-sphere') {
      this.ensureLiveMapReady(cx);
      this.syncLiveTimer(cx);
    }
    this.turningDriver.sync(this.state, this.activeOnScreen, this.reducedMotion, cx);
  }

  syncVisibility(isDebugTab: boolean, reducedMotion: boolean, cx: Context | AsyncContext): void {
    this.activeOnScreen = isDebugTab;
    this.reducedMotion = reducedMotion;
    if (isDebugTab) {
      this.ensureReady(cx);
    } else {
      this.stopLiveTimer();
      this.stopSvgWeatherTimer(false);
      this.turningDriver.stop(true);
    }
  }

  close(): void {
    this.activeOnScreen = false;
    this.requestSeq += 1;
    this.svgHeroSeq += 1;
    this.svgSeededSeq += 1;
    this.svgLoadSeq += 1;
    this.liveMapRequestSeq += 1;
    this.stopLiveTimer();
    this.stopSvgWeatherTimer(true);
    this.turningDriver.close();
    this.bodyAssetStore.cleanupLiveFrames();
  }

  triggerRegen(cx: Context | AsyncContext): void {
    if (isChecking()) return;
    const seq = ++this.requestSeq;
    const { seed, biome, rings } = this.state.spec;
    this.loading = true;
    this.error = null;
    cx.spawn(async (asyncCx) => {
      try {
        const yieldTurn = () => asyncCx.sleep(1);
        const bundle = await this.bodyAssetStore.prepareForSpec({ seed, biome, rings }, yieldTurn);
        if (seq !== this.requestSeq) return;
        this.bundle = bundle;
        this.loading = false;

        if (this.stressPaths.length === 0) {
          const paths: string[] = [];
          for (let i = 0; i < STRESS_SURFACE_COUNT; i += 1) {
            await yieldTurn();
            const biomeKind = GENERATED_BIOMES[i % GENERATED_BIOMES.length] ?? 'verdant';
            const path = await this.bodyAssetStore.ensureStressSurface(
              { seed: STRESS_SURFACE_SEED_BASE + i * STRESS_SURFACE_SEED_STEP, biome: biomeKind },
              STRESS_SURFACE_SIZE_PX,
            );
            if (path !== null) paths.push(path);
          }
          this.stressPaths = paths;
        }
        asyncCx.notify();
      } catch (err) {
        if (seq !== this.requestSeq) return;
        this.loading = false;
        this.error = `Body asset generation failed: ${String(err)}`;
        asyncCx.notify();
      }
    });
  }

  handleAction(action: DebugAction, cx: Context): void {
    this.activeOnScreen = true;
    this.state = reduceDebugState(this.state, action);
    if (action.type === 'set-svg-world') {
      this.stopSvgWeatherTimer(true);
      this.ensureSvgHeroReady(cx);
    } else if (action.type === 'set-svg-weather-moving' && !action.moving) {
      this.stopSvgWeatherTimer(true);
      this.restoreStillSvgDisplayed();
    } else if (this.svgPlanets === null || this.svgLoadedWorld !== this.state.svgWorld) {
      this.ensureSvgHeroReady(cx);
    }
    if (action.type === 'step-svg-seed-page') {
      this.ensureSvgSeededPageReady(cx);
    }
    if (
      action.type === 'set-stress-count' ||
      action.type === 'set-svg-load-mode' ||
      (action.type === 'set-section' && action.section === 'stress')
    ) {
      this.ensureSvgLoadTestReady(cx);
    }
    if (needsSurfaceRegen(action) || (this.bundle === null && !this.loading)) {
      this.triggerRegen(cx);
    }
    if (this.state.section === 'live-sphere') {
      if (action.type === 'set-live-count') {
        this.bodyAssetStore.cleanupLiveStreams('g-');
        this.liveStressSlots = [];
        this.liveSamples.length = 0;
        this.liveLastReadoutMs = 0;
        this.renderSingleLiveFrame(cx);
      } else if (needsLiveMapRegen(action) || (this.liveMap === null && !this.liveMapBuilding)) {
        this.ensureLiveMapReady(cx);
      } else if (action.type === 'set-live-size') {
        this.liveSamples.length = 0;
        this.liveLastReadoutMs = 0;
        this.renderSingleLiveFrame(cx);
      }
    }
    if (needsLiveTimerSync(action)) {
      this.syncLiveTimer(cx);
    }
    if (needsSvgWeatherTimerSync(action)) {
      this.syncSvgWeatherTimer(cx);
      this.publishSvgTelemetry(true);
    }
    if (needsTurningTimerSync(action)) {
      this.turningDriver.sync(this.state, this.activeOnScreen, this.reducedMotion, cx);
    }
    cx.notify();
  }

  renderCanvas(t: UiTokens, reducedMotion: boolean): NativeElement {
    this.reducedMotion = reducedMotion;
    const svgPendingPaths: Record<SvgPlanetSizePx, string | null> = {
      256: this.svgPending[256]?.path ?? null,
      96: this.svgPending[96]?.path ?? null,
      32: this.svgPending[32]?.path ?? null,
    };
    const turningProps = this.turningDriver.viewProps();
    return renderDebugTab({
      t,
      state: this.state,
      svgPlanets: this.svgPlanets,
      svgSeededPage: this.svgSeededPage,
      svgDisplayedPaths: this.svgDisplayed,
      svgPendingPaths,
      svgTelemetry: this.svgTelemetry,
      svgLoadTest: this.svgLoadTest,
      ...turningProps,
      bundle: this.bundle,
      stressSurfacePaths: this.stressPaths,
      liveCurrFramePath: this.liveCurrFramePath,
      livePrevFramePath: this.livePrevFramePath,
      liveGlowOverlayPath: this.liveGlowOverlayPath,
      liveFlatMapPath: this.liveFlatMapPath,
      liveStressSlots: this.liveStressSlots,
      liveTelemetry: this.liveTelemetry,
      liveMapBuilding: this.liveMapBuilding,
      error: this.error,
      reducedMotion,
      fpsMonitorZone: this.state.showFps ? fps_monitor() : null,
      onDispatch: (action, actionCx) => this.handleAction(action, actionCx),
      onSvgPendingLoaded: (size, path, loadCx) => this.handleSvgPendingLoaded(size, path, loadCx),
    });
  }

  private ensureSvgHeroReady(cx: Context | AsyncContext): void {
    if (isChecking()) return;
    const world = this.state.svgWorld;
    const seq = ++this.svgHeroSeq;
    const def = getSvgPlanetDefinition(world);
    cx.spawn(async (asyncCx) => {
      try {
        const result = await this.svgPlanetStore.prepareHeroPlanets(def, () => asyncCx.sleep(1));
        if (seq !== this.svgHeroSeq || result === null) return;
        this.svgPlanets = result;
        this.svgLoadedWorld = world;
        for (const size of SVG_PLANET_SIZES) {
          this.svgDisplayed[size] = result[size].path;
          this.svgPending[size] = null;
        }
        this.publishSvgTelemetry(true);
        if (this.state.section === 'svg-planet' && this.state.svgWeatherMoving) {
          this.syncSvgWeatherTimer(asyncCx);
        }
        asyncCx.notify();
      } catch (err) {
        if (seq !== this.svgHeroSeq) return;
        this.error = `SVG planet generation failed: ${String(err)}`;
        asyncCx.notify();
      }
    });
  }

  private restoreStillSvgDisplayed(): void {
    if (this.svgPlanets === null) return;
    for (const size of SVG_PLANET_SIZES) {
      this.svgDisplayed[size] = this.svgPlanets[size].path;
      this.svgPending[size] = null;
    }
    this.publishSvgTelemetry(true);
  }

  private handleSvgPendingLoaded(size: SvgPlanetSizePx, path: string, cx: Context): void {
    const pending = this.svgPending[size];
    if (pending === null || pending.path !== path) return;
    this.svgDisplayed[size] = path;
    this.svgPending[size] = null;
    const now = nowPerfMs();
    const rasterWaitMs = Math.max(0, now - pending.emittedAtMs);
    const list = this.svgDeliveredSamples[size];
    list.push({ tsMs: now, rasterWaitMs });
    while (list.length > 0 && now - (list[0]?.tsMs ?? now) > SVG_RATE_WINDOW_MS) {
      list.shift();
    }
    this.publishSvgTelemetry(false);
    cx.notify();
  }

  private stopSvgWeatherTimer(cleanupFiles: boolean): void {
    this.svgWeatherTask?.cancel();
    this.svgWeatherTask = null;
    this.svgWeatherStartMs = 0;
    this.svgWeatherLastTickMs = 0;
    this.svgLastReadoutMs = 0;
    for (const size of SVG_PLANET_SIZES) {
      this.svgPending[size] = null;
      this.svgEmitInFlight[size] = false;
      this.svgLastEmitMs[size] = 0;
      this.svgDeliveredSamples[size].length = 0;
    }
    this.svgGenSamples.length = 0;
    if (cleanupFiles) {
      this.svgWeatherElapsedSec = 0;
      this.svgPlanetStore.cleanupMotionFrames();
    }
  }

  private syncSvgWeatherTimer(cx: Context | AsyncContext): void {
    this.stopSvgWeatherTimer(false);
    const shouldRun =
      this.activeOnScreen &&
      this.state.section === 'svg-planet' &&
      this.state.svgWeatherMoving &&
      !this.reducedMotion &&
      !isChecking();
    if (!shouldRun) return;

    this.svgWeatherStartMs = nowPerfMs();
    this.svgWeatherLastTickMs = this.svgWeatherStartMs;
    this.svgWeatherTask = cx.timer.every(SVG_SCHEDULER_TICK_MS, (tickCx) => {
      if (!isWindowVisible()) return;
      if (this.state.section !== 'svg-planet' || !this.state.svgWeatherMoving) {
        this.stopSvgWeatherTimer(false);
        return;
      }
      if (this.svgPlanets === null || this.svgLoadedWorld !== this.state.svgWorld) return;

      const now = nowPerfMs();
      const dtSec = Math.max(0.01, Math.min(0.25, (now - this.svgWeatherLastTickMs) / 1000));
      this.svgWeatherLastTickMs = now;
      this.svgWeatherElapsedSec += dtSec * this.state.svgWeatherSpeed;
      const weatherTimeSec = pingPongWeatherTime(this.svgWeatherElapsedSec);
      const world = this.state.svgWorld;
      const def = getSvgPlanetDefinition(world);

      for (const size of SVG_PLANET_SIZES) {
        const pending = this.svgPending[size];
        if (pending !== null && now - pending.emittedAtMs > SVG_PENDING_TIMEOUT_MS) {
          this.svgPending[size] = null;
        }
        if (this.svgPending[size] !== null || this.svgEmitInFlight[size]) continue;

        const rateHz = Math.max(0.25, this.state.svgWeatherRates[size]);
        const minIntervalMs = 1000 / rateHz;
        if (this.svgLastEmitMs[size] !== 0 && now - this.svgLastEmitMs[size] < minIntervalMs) {
          continue;
        }

        this.svgLastEmitMs[size] = now;
        this.svgEmitInFlight[size] = true;
        tickCx.spawn(async (asyncCx) => {
          try {
            const written = await this.svgPlanetStore.writeWeatherMotionFrame(
              def,
              size,
              weatherTimeSec,
            );
            if (
              written !== null &&
              this.state.section === 'svg-planet' &&
              this.state.svgWeatherMoving &&
              this.state.svgWorld === world
            ) {
              const doneAt = nowPerfMs();
              this.svgPending[size] = { path: written.path, emittedAtMs: doneAt };
              this.svgGenSamples.push({
                tsMs: doneAt,
                genMs: written.generateMs,
                writeMs: written.writeMs,
              });
              while (
                this.svgGenSamples.length > 1 &&
                doneAt - (this.svgGenSamples[0]?.tsMs ?? doneAt) > ROLLING_WINDOW_MS
              ) {
                this.svgGenSamples.shift();
              }
              this.publishSvgTelemetry(false);
              asyncCx.notify();
            }
          } finally {
            this.svgEmitInFlight[size] = false;
          }
        });
      }
    });
  }

  private publishSvgTelemetry(force: boolean): void {
    const now = nowPerfMs();
    if (!force && this.svgLastReadoutMs !== 0 && now - this.svgLastReadoutMs < READOUT_REFRESH_MS) {
      return;
    }
    this.svgLastReadoutMs = now;

    let genMs = 0;
    let writeMs = 0;
    if (this.svgGenSamples.length > 0) {
      for (const s of this.svgGenSamples) {
        genMs += s.genMs;
        writeMs += s.writeMs;
      }
      genMs /= this.svgGenSamples.length;
      writeMs /= this.svgGenSamples.length;
    } else if (this.svgPlanets !== null) {
      genMs =
        (this.svgPlanets[256].generateMs +
          this.svgPlanets[96].generateMs +
          this.svgPlanets[32].generateMs) /
        3;
    }

    const activeWindowMs =
      this.svgWeatherStartMs > 0
        ? Math.max(500, Math.min(SVG_RATE_WINDOW_MS, now - this.svgWeatherStartMs))
        : SVG_RATE_WINDOW_MS;

    const statsFor = (
      size: SvgPlanetSizePx,
    ): { readonly achievedHz: number; readonly rasterWaitMs: number } => {
      const list = this.svgDeliveredSamples[size];
      while (list.length > 0 && now - (list[0]?.tsMs ?? now) > SVG_RATE_WINDOW_MS) {
        list.shift();
      }
      if (!this.state.svgWeatherMoving || list.length === 0) {
        return { achievedHz: 0, rasterWaitMs: 0 };
      }
      let waitSum = 0;
      for (const sample of list) {
        waitSum += sample.rasterWaitMs;
      }
      const rasterWaitMs = waitSum / list.length;
      const achievedHz = (list.length * 1000) / activeWindowMs;
      return { achievedHz, rasterWaitMs };
    };

    const s256 = statsFor(256);
    const s96 = statsFor(96);
    const s32 = statsFor(32);
    const rates = this.state.svgWeatherRates;
    this.svgTelemetry = {
      genMs,
      writeMs,
      filesOnDisk: this.svgPlanetStore.diskFileCount(),
      weatherTimeSec: this.state.svgWeatherMoving
        ? pingPongWeatherTime(this.svgWeatherElapsedSec)
        : 0,
      perSize: {
        256: {
          requestedHz: rates[256],
          achievedHz: s256.achievedHz,
          rasterWaitMs: s256.rasterWaitMs,
        },
        96: { requestedHz: rates[96], achievedHz: s96.achievedHz, rasterWaitMs: s96.rasterWaitMs },
        32: { requestedHz: rates[32], achievedHz: s32.achievedHz, rasterWaitMs: s32.rasterWaitMs },
      },
    };
  }

  private ensureSvgSeededPageReady(cx: Context | AsyncContext): void {
    if (isChecking()) return;
    const startSeed = this.state.svgSeedPageStart;
    if (this.svgSeededPage !== null && this.svgSeededPage.startSeed === startSeed) {
      this.svgSeededPageRequestedStart = startSeed;
      return;
    }
    this.svgSeededPageRequestedStart = startSeed;
    const seq = ++this.svgSeededSeq;
    const defs = buildSeededWorldPage(startSeed);
    cx.spawn(async (asyncCx) => {
      try {
        const result = await this.svgPlanetStore.prepareSeededWorldPage(startSeed, defs, () =>
          asyncCx.sleep(1),
        );
        if (seq !== this.svgSeededSeq || result === null) return;
        this.svgSeededPage = result;
        this.publishSvgTelemetry(true);
        asyncCx.notify();
      } catch (err) {
        if (seq !== this.svgSeededSeq) return;
        this.error = `Seeded worlds generation failed: ${String(err)}`;
        asyncCx.notify();
      }
    });
  }

  private ensureSvgLoadTestReady(cx: Context | AsyncContext): void {
    if (isChecking()) return;
    const count = this.state.stressCount;
    const mode = this.state.svgLoadMode;
    if (
      this.svgLoadTest !== null &&
      this.svgLoadTest.entries.length === count &&
      this.svgLoadTest.mode === mode
    ) {
      return;
    }
    const seq = ++this.svgLoadSeq;
    const defs =
      mode === 'distinct'
        ? buildDistinctLoadTestDefinitions(count)
        : buildSvgLoadTestDefinitions(count);
    cx.spawn(async (asyncCx) => {
      try {
        const result = await this.svgPlanetStore.prepareLoadTestPlanets(
          defs,
          SVG_LOAD_TEST_SIZE_PX,
          () => asyncCx.sleep(1),
          mode,
        );
        if (seq !== this.svgLoadSeq) return;
        this.svgLoadTest = result;
        this.publishSvgTelemetry(true);
        asyncCx.notify();
      } catch (err) {
        if (seq !== this.svgLoadSeq) return;
        this.error = `SVG load test generation failed: ${String(err)}`;
        asyncCx.notify();
      }
    });
  }

  private currentLiveMapKey(): string {
    const { seed, biome } = this.state.spec;
    return `${biome}_s${seed >>> 0}_${this.state.liveMapResolution}`;
  }

  private async ensureGlowOverlayForCurrent(): Promise<void> {
    const size = this.state.liveSphereSize;
    const biome = this.state.spec.biome;
    const key = `${biome}_${size}`;
    if (this.liveGlowOverlayKey === key && this.liveGlowOverlayPath !== null) return;
    const path = await this.bodyAssetStore.ensureLiveGlowOverlay(size, biome);
    if (path !== null) {
      this.liveGlowOverlayPath = path;
      this.liveGlowOverlayKey = key;
    }
  }

  private ensureLiveMapReady(cx: Context | AsyncContext): void {
    if (isChecking()) return;
    const key = this.currentLiveMapKey();
    if (this.liveMap !== null && this.liveMapKey === key && this.liveFlatMapPath !== null) {
      if (this.liveCurrFramePath === null || this.liveGlowOverlayPath === null) {
        this.renderSingleLiveFrame(cx);
      }
      return;
    }

    const seq = ++this.liveMapRequestSeq;
    const { seed, biome } = this.state.spec;
    const res = this.state.liveMapResolution;
    this.liveMapBuilding = true;
    this.liveSamples.length = 0;
    this.liveLastReadoutMs = 0;
    cx.spawn(async (asyncCx) => {
      try {
        const t0 = nowPerfMs();
        const map = await buildSurfaceDiffuseMapAsync({ seed, biome }, res, () => asyncCx.sleep(1));
        if (seq !== this.liveMapRequestSeq) return;
        const mapBuildMs = nowPerfMs() - t0;
        const preview = await this.bodyAssetStore.writeLiveDiffuseMapPreview(key, map);
        if (seq !== this.liveMapRequestSeq) return;
        await this.ensureGlowOverlayForCurrent();
        if (seq !== this.liveMapRequestSeq) return;

        this.liveMap = map;
        this.liveMapKey = key;
        this.liveFlatMapPath = preview?.path ?? null;
        this.liveMapBuilding = false;
        this.liveTelemetry = {
          ...this.liveTelemetry,
          mapBuildMs,
          mapBytes: preview?.bytes ?? 0,
          mapVersion: map.version,
        };
        await this.renderAndWriteLiveFrame(true);
        asyncCx.notify();
      } catch (err) {
        if (seq !== this.liveMapRequestSeq) return;
        this.liveMapBuilding = false;
        this.error = `Live diffuse map build failed: ${String(err)}`;
        asyncCx.notify();
      }
    });
  }

  private ensureLiveFrameBuffer(size: LiveSphereSizePx): PamFrameBuffer {
    if (this.liveFrameBuf === null || this.liveFrameBuf.width !== size) {
      this.liveFrameBuf = createPamFrameBuffer(size, size);
    }
    return this.liveFrameBuf;
  }

  private renderSingleLiveFrame(cx: Context | AsyncContext): void {
    if (
      isChecking() ||
      (this.state.liveSphereCount === 1 && this.liveMap === null) ||
      this.liveFrameInFlight
    ) {
      return;
    }
    cx.spawn(async (asyncCx) => {
      if (this.state.liveSphereCount === 1) {
        await this.ensureGlowOverlayForCurrent();
      }
      await this.renderAndWriteLiveFrame(true);
      asyncCx.notify();
    });
  }

  private async renderAndWriteLiveFrame(forceReadoutPublish = false): Promise<void> {
    if (this.liveFrameInFlight) return;
    if (this.state.liveSphereCount > 1) {
      await this.renderAndWriteLiveStressGrid(forceReadoutPublish);
      return;
    }
    if (this.liveMap === null) return;
    this.liveFrameInFlight = true;
    try {
      const size = this.state.liveSphereSize;
      await this.ensureGlowOverlayForCurrent();
      const buf = this.ensureLiveFrameBuffer(size);
      const layer = createLiveSurfaceLayer(
        this.liveMap,
        this.state.spec.biome,
        this.state.liveSphereAngleRad,
      );
      const stats = renderLiveSphereSurfaceFrame(
        layer,
        size,
        buf,
        LIVE_SURFACE_TILT_X,
        LIVE_SURFACE_TILT_Z,
      );
      const written = await this.bodyAssetStore.writeLiveFrame(buf.bytes, `${size}`);
      if (written !== null) {
        this.livePrevFramePath = this.liveCurrFramePath;
        this.liveCurrFramePath = written.path;
        this.recordLiveTelemetrySample(
          stats.scriptMs,
          written.writeMs,
          written.bytes,
          stats.activePixels,
          forceReadoutPublish,
        );
      }
    } finally {
      this.liveFrameInFlight = false;
    }
  }

  private async ensureLiveStressAssets(): Promise<void> {
    const seed = this.state.spec.seed;
    if (this.liveStressMapsSeed !== seed) {
      this.liveStressMaps.clear();
      this.liveStressMapsSeed = seed;
    }
    for (let i = 0; i < GENERATED_BIOMES.length; i += 1) {
      const biome = GENERATED_BIOMES[i] ?? 'verdant';
      if (!this.liveStressMaps.has(biome)) {
        const map = await buildSurfaceDiffuseMapAsync(
          { seed: seed + i * STRESS_SURFACE_SEED_STEP, biome },
          '128x64',
          () => Promise.resolve(),
        );
        this.liveStressMaps.set(biome, map);
      }
      if (!this.liveStressGlows.has(biome)) {
        const glowPath = await this.bodyAssetStore.ensureLiveGlowOverlay(
          LIVE_STRESS_TILE_PX,
          biome,
        );
        if (glowPath !== null) this.liveStressGlows.set(biome, glowPath);
      }
    }
  }

  private async renderAndWriteLiveStressGrid(forceReadoutPublish: boolean): Promise<void> {
    this.liveFrameInFlight = true;
    try {
      const count = this.state.liveSphereCount;
      await this.ensureLiveStressAssets();
      while (this.liveStressBufs.length < count) {
        this.liveStressBufs.push(createPamFrameBuffer(LIVE_STRESS_TILE_PX, LIVE_STRESS_TILE_PX));
      }

      const baseAngle = this.state.liveSphereAngleRad;
      const tScript0 = nowPerfMs();
      let totalActivePixels = 0;
      for (let i = 0; i < count; i += 1) {
        const biome = GENERATED_BIOMES[i % GENERATED_BIOMES.length] ?? 'verdant';
        const map = this.liveStressMaps.get(biome);
        const buf = this.liveStressBufs[i];
        if (map === undefined || buf === undefined) continue;
        const speedMul = 0.75 + (i % 7) * 0.14;
        const angle = baseAngle * speedMul + i * LIVE_STRESS_PHASE_STEP_RAD;
        const layer = createLiveSurfaceLayer(map, biome, angle);
        const stats = renderLiveSphereSurfaceFrame(
          layer,
          LIVE_STRESS_TILE_PX,
          buf,
          LIVE_SURFACE_TILT_X,
          LIVE_SURFACE_TILT_Z,
        );
        totalActivePixels += stats.activePixels;
      }
      const scriptMs = nowPerfMs() - tScript0;

      const tWrite0 = nowPerfMs();
      const writes = await Promise.all(
        Array.from({ length: count }, (_, i) => {
          const buf = this.liveStressBufs[i];
          return buf !== undefined
            ? this.bodyAssetStore.writeLiveFrame(buf.bytes, `g-${i}`)
            : Promise.resolve(null);
        }),
      );
      const writeMs = nowPerfMs() - tWrite0;

      let totalBytes = 0;
      const nextSlots: LiveSphereGridSlot[] = [];
      for (let i = 0; i < count; i += 1) {
        const written = writes[i] ?? null;
        const prevSlot = this.liveStressSlots[i];
        const biome = GENERATED_BIOMES[i % GENERATED_BIOMES.length] ?? 'verdant';
        if (written !== null) totalBytes += written.bytes;
        nextSlots.push({
          currPath: written?.path ?? prevSlot?.currPath ?? null,
          prevPath: prevSlot?.currPath ?? null,
          glowPath: this.liveStressGlows.get(biome) ?? null,
        });
      }
      this.liveStressSlots = nextSlots;
      this.recordLiveTelemetrySample(
        scriptMs,
        writeMs,
        totalBytes,
        totalActivePixels,
        forceReadoutPublish,
      );
    } finally {
      this.liveFrameInFlight = false;
    }
  }

  private recordLiveTelemetrySample(
    scriptMs: number,
    writeMs: number,
    frameBytes: number,
    activePixels: number,
    forceReadoutPublish: boolean,
  ): void {
    this.liveFramesTotal += 1;
    const now = nowPerfMs();
    this.liveSamples.push({
      tsMs: now,
      scriptMs,
      writeMs,
      bytes: frameBytes,
    });
    while (
      this.liveSamples.length > 1 &&
      now - (this.liveSamples[0]?.tsMs ?? now) > ROLLING_WINDOW_MS
    ) {
      this.liveSamples.shift();
    }

    const shouldPublish =
      forceReadoutPublish ||
      this.liveLastReadoutMs === 0 ||
      now - this.liveLastReadoutMs >= READOUT_REFRESH_MS;

    if (!shouldPublish) return;

    this.liveLastReadoutMs = now;
    const n = this.liveSamples.length;
    let sumScript = 0;
    let sumWrite = 0;
    let sumBytes = 0;
    for (const sample of this.liveSamples) {
      sumScript += sample.scriptMs;
      sumWrite += sample.writeMs;
      sumBytes += sample.bytes;
    }
    const oldestTs = this.liveSamples[0]?.tsMs ?? now;
    const spanMs = Math.max(1000 / this.state.liveSphereFps, now - oldestTs);
    const achievedFps =
      n <= 1 ? Math.min(this.state.liveSphereFps, 1000 / spanMs) : ((n - 1) * 1000) / spanMs;
    const bytesPerSec =
      n <= 1
        ? frameBytes * achievedFps
        : ((sumBytes - (this.liveSamples[0]?.bytes ?? 0)) * 1000) / spanMs;

    this.liveTelemetry = {
      ...this.liveTelemetry,
      scriptMs: sumScript / n,
      writeMs: sumWrite / n,
      achievedFps: Math.min(this.state.liveSphereFps, achievedFps),
      bytesPerSec,
      activePixels,
      frameBytes,
      framesRendered: this.liveFramesTotal,
      displayAngleDeg: Math.round(((this.state.liveSphereAngleRad * 180) / Math.PI) % 360),
    };
  }

  private stopLiveTimer(): void {
    this.liveTickTask?.cancel();
    this.liveTickTask = null;
    this.liveLastTickMs = 0;
    this.liveLastReadoutMs = 0;
    this.liveSamples.length = 0;
  }

  private syncLiveTimer(cx: Context | AsyncContext): void {
    this.stopLiveTimer();
    const shouldRun =
      this.activeOnScreen &&
      this.state.section === 'live-sphere' &&
      this.state.liveSpherePlaying &&
      !this.reducedMotion &&
      !isChecking();
    if (!shouldRun) return;

    const intervalMs = Math.max(16, Math.round(1000 / this.state.liveSphereFps));
    this.liveLastTickMs = nowPerfMs();
    this.liveTickTask = cx.timer.every(intervalMs, (tickCx) => {
      if (!isWindowVisible()) return;
      if (this.state.section !== 'live-sphere' || !this.state.liveSpherePlaying) {
        this.stopLiveTimer();
        return;
      }
      if (this.state.liveSphereCount === 1 && this.liveMap === null) return;
      if (this.liveFrameInFlight) return;
      const now = nowPerfMs();
      const dtSec = Math.max(0.004, Math.min(0.2, (now - this.liveLastTickMs) / 1000));
      this.liveLastTickMs = now;
      this.state = reduceDebugState(this.state, {
        type: 'live-tick',
        deltaRad: dtSec * LIVE_SPIN_RAD_PER_SEC,
      });
      tickCx.spawn(async (asyncCx) => {
        await this.renderAndWriteLiveFrame(false);
        asyncCx.notify();
      });
    });
  }
}

function createEmptySvgTelemetry(
  rates: Readonly<Record<SvgPlanetSizePx, number>> = DEFAULT_SVG_WEATHER_RATES,
): SvgWeatherTelemetry {
  return {
    genMs: 0,
    writeMs: 0,
    filesOnDisk: 0,
    weatherTimeSec: 0,
    perSize: {
      256: { requestedHz: rates[256], achievedHz: 0, rasterWaitMs: 0 },
      96: { requestedHz: rates[96], achievedHz: 0, rasterWaitMs: 0 },
      32: { requestedHz: rates[32], achievedHz: 0, rasterWaitMs: 0 },
    },
  };
}
