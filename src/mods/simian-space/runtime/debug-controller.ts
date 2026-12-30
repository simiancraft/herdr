import { fps_monitor } from 'gpui-fps';
import type { AsyncContext, Context, NativeElement, Task } from 'gpui-kit';
import { GeneratedBodyAssetStore } from '../io/body-assets.ts';
import { isChecking, isWindowVisible } from '../io/herdr.ts';
import {
  createInitialDebugState,
  type DebugAction,
  type DebugScreenState,
  needsLiveMapRegen,
  needsLiveTimerSync,
  needsSurfaceRegen,
  reduceDebugState,
} from '../model/body/debug-state.ts';
import {
  buildSurfaceDiffuseMapAsync,
  createLiveSurfaceLayer,
  createPamFrameBuffer,
  LIVE_SURFACE_TILT_X,
  LIVE_SURFACE_TILT_Z,
  type PamFrameBuffer,
  primeLiveFrameHalo,
  renderLiveSphereSurfaceFrame,
} from '../model/body/live-sphere.ts';
import type { EquirectangularDiffuseMap } from '../model/body/onion.ts';
import { GENERATED_BIOME_PALETTES } from '../model/body/palettes.ts';
import {
  GENERATED_BIOMES,
  type GeneratedBodyBundle,
  type LiveSphereSizePx,
  nowPerfMs,
} from '../model/body/spec.ts';
import { formatPngEncoderSummary, getPngEncoderDiagnostics } from '../model/body/zlib-codec.ts';
import type { UiTokens } from '../ui/tokens.ts';
import { renderDebugTab } from '../views/debug/index.ts';
import type { LiveSphereTelemetry } from '../views/debug/parts/live-sphere-stage.ts';

const STRESS_SURFACE_COUNT = 10;
const STRESS_SURFACE_SEED_BASE = 100;
const STRESS_SURFACE_SEED_STEP = 37;
const STRESS_SURFACE_SIZE_PX = 32;
const LIVE_SPIN_RAD_PER_SEC = 0.52;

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
};

/**
 * Owns Debug screen state, sequence-guarded async procedural body asset generation,
 * and the Live sphere equirectangular diffuse-map renderer + idle-free repaint timer.
 */
export class DebugController {
  private state: DebugScreenState = createInitialDebugState();
  private readonly bodyAssetStore = new GeneratedBodyAssetStore();
  private bundle: GeneratedBodyBundle | null = null;
  private stressPaths: readonly string[] = [];
  private loading = false;
  private error: string | null = null;
  private surfaceGenCount = 0;
  private requestSeq = 0;

  private liveMap: EquirectangularDiffuseMap | null = null;
  private liveMapKey: string | null = null;
  private liveMapBuilding = false;
  private liveMapRequestSeq = 0;
  private liveFlatMapPath: string | null = null;
  private liveCurrFramePath: string | null = null;
  private livePrevFramePath: string | null = null;
  private liveFrameBuf: PamFrameBuffer | null = null;
  private liveFrameBufTag: string | null = null;
  private liveFrameInFlight = false;
  private liveTickTask: Task | null = null;
  private liveLastTickMs = 0;
  private liveWindowStartMs = 0;
  private liveWindowFrames = 0;
  private liveWindowBytes = 0;
  private liveTelemetry: LiveSphereTelemetry = EMPTY_LIVE_TELEMETRY;

  private activeOnScreen = false;
  private reducedMotion = false;

  ensureReady(cx: Context | AsyncContext): void {
    this.activeOnScreen = true;
    if (this.bundle === null && !this.loading) {
      this.triggerRegen(cx);
    }
    if (this.state.section === 'live-sphere') {
      this.ensureLiveMapReady(cx);
      this.syncLiveTimer(cx);
    }
  }

  syncVisibility(isDebugTab: boolean, reducedMotion: boolean, cx: Context | AsyncContext): void {
    this.activeOnScreen = isDebugTab;
    this.reducedMotion = reducedMotion;
    if (isDebugTab) {
      this.ensureReady(cx);
    } else {
      this.stopLiveTimer();
    }
  }

  close(): void {
    this.activeOnScreen = false;
    this.requestSeq += 1;
    this.liveMapRequestSeq += 1;
    this.stopLiveTimer();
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
        this.surfaceGenCount += 1;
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
    if (needsSurfaceRegen(action) || (this.bundle === null && !this.loading)) {
      this.triggerRegen(cx);
    }
    if (this.state.section === 'live-sphere') {
      if (needsLiveMapRegen(action) || (this.liveMap === null && !this.liveMapBuilding)) {
        this.ensureLiveMapReady(cx);
      } else if (action.type === 'set-live-size') {
        this.renderSingleLiveFrame(cx);
      }
    }
    if (needsLiveTimerSync(action)) {
      this.syncLiveTimer(cx);
    }
    cx.notify();
  }

  renderCanvas(t: UiTokens, reducedMotion: boolean): NativeElement {
    this.reducedMotion = reducedMotion;
    return renderDebugTab({
      t,
      state: this.state,
      bundle: this.bundle,
      stressSurfacePaths: this.stressPaths,
      liveCurrFramePath: this.liveCurrFramePath,
      livePrevFramePath: this.livePrevFramePath,
      liveFlatMapPath: this.liveFlatMapPath,
      liveTelemetry: this.liveTelemetry,
      liveMapBuilding: this.liveMapBuilding,
      loading: this.loading,
      error: this.error,
      encoderSummary: formatPngEncoderSummary(getPngEncoderDiagnostics()),
      surfaceGenCount: this.surfaceGenCount,
      reducedMotion,
      fpsMonitorZone: this.state.showFps ? fps_monitor() : null,
      onDispatch: (action, actionCx) => this.handleAction(action, actionCx),
    });
  }

  private currentLiveMapKey(): string {
    const { seed, biome } = this.state.spec;
    return `${biome}_s${seed >>> 0}_${this.state.liveMapResolution}`;
  }

  private ensureLiveMapReady(cx: Context | AsyncContext): void {
    if (isChecking()) return;
    const key = this.currentLiveMapKey();
    if (this.liveMap !== null && this.liveMapKey === key && this.liveFlatMapPath !== null) {
      if (this.liveCurrFramePath === null) {
        this.renderSingleLiveFrame(cx);
      }
      return;
    }

    const seq = ++this.liveMapRequestSeq;
    const { seed, biome } = this.state.spec;
    const res = this.state.liveMapResolution;
    this.liveMapBuilding = true;
    cx.spawn(async (asyncCx) => {
      try {
        const t0 = nowPerfMs();
        const map = await buildSurfaceDiffuseMapAsync({ seed, biome }, res, () => asyncCx.sleep(1));
        if (seq !== this.liveMapRequestSeq) return;
        const mapBuildMs = nowPerfMs() - t0;
        const preview = await this.bodyAssetStore.writeLiveDiffuseMapPreview(key, map);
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
        await this.renderAndWriteLiveFrame();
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
    const biome = this.state.spec.biome;
    const tag = `${size}_${biome}`;
    if (this.liveFrameBuf === null || this.liveFrameBuf.width !== size) {
      this.liveFrameBuf = createPamFrameBuffer(size, size);
      this.liveFrameBufTag = null;
    }
    if (this.liveFrameBufTag !== tag) {
      primeLiveFrameHalo(this.liveFrameBuf, size, GENERATED_BIOME_PALETTES[biome].rim);
      this.liveFrameBufTag = tag;
    }
    return this.liveFrameBuf;
  }

  private renderSingleLiveFrame(cx: Context | AsyncContext): void {
    if (isChecking() || this.liveMap === null || this.liveFrameInFlight) return;
    cx.spawn(async (asyncCx) => {
      await this.renderAndWriteLiveFrame();
      asyncCx.notify();
    });
  }

  private async renderAndWriteLiveFrame(): Promise<void> {
    if (this.liveMap === null || this.liveFrameInFlight) return;
    this.liveFrameInFlight = true;
    try {
      const size = this.state.liveSphereSize;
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

        const now = nowPerfMs();
        if (this.liveWindowStartMs === 0) {
          this.liveWindowStartMs = now;
        }
        this.liveWindowFrames += 1;
        this.liveWindowBytes += written.bytes;
        const elapsedMs = now - this.liveWindowStartMs;
        let achievedFps = this.liveTelemetry.achievedFps;
        let bytesPerSec = this.liveTelemetry.bytesPerSec;
        if (elapsedMs >= 450) {
          achievedFps = (this.liveWindowFrames * 1000) / elapsedMs;
          bytesPerSec = (this.liveWindowBytes * 1000) / elapsedMs;
          this.liveWindowStartMs = now;
          this.liveWindowFrames = 0;
          this.liveWindowBytes = 0;
        } else if (achievedFps === 0 && elapsedMs > 0) {
          achievedFps = Math.min(
            this.state.liveSphereFps,
            (this.liveWindowFrames * 1000) / elapsedMs,
          );
          bytesPerSec = (this.liveWindowBytes * 1000) / elapsedMs;
        }

        this.liveTelemetry = {
          ...this.liveTelemetry,
          scriptMs: stats.scriptMs,
          writeMs: written.writeMs,
          achievedFps,
          bytesPerSec,
          activePixels: stats.activePixels,
          frameBytes: written.bytes,
          framesRendered: this.liveTelemetry.framesRendered + 1,
        };
      }
    } finally {
      this.liveFrameInFlight = false;
    }
  }

  private stopLiveTimer(): void {
    this.liveTickTask?.cancel();
    this.liveTickTask = null;
    this.liveLastTickMs = 0;
    this.liveWindowStartMs = 0;
    this.liveWindowFrames = 0;
    this.liveWindowBytes = 0;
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
    this.liveWindowStartMs = this.liveLastTickMs;
    this.liveTickTask = cx.timer.every(intervalMs, (tickCx) => {
      if (!isWindowVisible()) return;
      if (this.state.section !== 'live-sphere' || !this.state.liveSpherePlaying) {
        this.stopLiveTimer();
        return;
      }
      if (this.liveMap === null || this.liveFrameInFlight) return;
      const now = nowPerfMs();
      const dtSec = Math.max(0.004, Math.min(0.2, (now - this.liveLastTickMs) / 1000));
      this.liveLastTickMs = now;
      this.state = reduceDebugState(this.state, {
        type: 'live-tick',
        deltaRad: dtSec * LIVE_SPIN_RAD_PER_SEC,
      });
      tickCx.spawn(async (asyncCx) => {
        await this.renderAndWriteLiveFrame();
        asyncCx.notify();
      });
    });
  }
}
