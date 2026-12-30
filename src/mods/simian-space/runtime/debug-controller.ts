import { fps_monitor } from 'gpui-fps';
import type { AsyncContext, Context, NativeElement, Task } from 'gpui-kit';
import { GeneratedBodyAssetStore } from '../io/body-assets.ts';
import { isChecking, isWindowVisible } from '../io/herdr.ts';
import {
  createInitialDebugState,
  type DebugAction,
  type DebugScreenState,
  needsOnionRegen,
  needsOnionTimerSync,
  needsSurfaceRegen,
  reduceDebugState,
} from '../model/body/debug-state.ts';
import {
  GENERATED_BIOMES,
  type GeneratedBodyBundle,
  type OnionBuildMeasurement,
  type OnionFrameSetBundle,
  onionFrameSetKey,
} from '../model/body/spec.ts';
import { formatPngEncoderSummary, getPngEncoderDiagnostics } from '../model/body/zlib-codec.ts';
import type { UiTokens } from '../ui/tokens.ts';
import { renderDebugTab } from '../views/debug/index.ts';

const STRESS_SURFACE_COUNT = 10;
const STRESS_SURFACE_SEED_BASE = 100;
const STRESS_SURFACE_SEED_STEP = 37;
const STRESS_SURFACE_SIZE_PX = 32;

/**
 * Owns Debug screen state, sequence-guarded async procedural body asset generation,
 * Onion rotation frame-set builds, and the Onion playback timer (cancelled whenever idle).
 */
export class DebugController {
  private state: DebugScreenState = createInitialDebugState();
  private readonly bodyAssetStore = new GeneratedBodyAssetStore();
  private bundle: GeneratedBodyBundle | null = null;
  private stressPaths: readonly string[] = [];
  private onionBundle: OnionFrameSetBundle | null = null;
  private onionStressBundle: OnionFrameSetBundle | null = null;
  private readonly onionMeasurementMap = new Map<string, OnionBuildMeasurement>();
  private loading = false;
  private onionLoading = false;
  private onionProgress: string | null = null;
  private error: string | null = null;
  private surfaceGenCount = 0;
  private requestSeq = 0;
  private onionRequestSeq = 0;
  private onionTickTask: Task | null = null;
  private activeOnScreen = false;
  private reducedMotion = false;

  ensureReady(cx: Context | AsyncContext): void {
    this.activeOnScreen = true;
    if (this.bundle === null && !this.loading) {
      this.triggerRegen(cx);
    }
    if (this.state.section === 'onion') {
      this.ensureOnionReady(cx);
      this.syncOnionTimer(cx);
    }
  }

  syncVisibility(isDebugTab: boolean, reducedMotion: boolean, cx: Context | AsyncContext): void {
    this.activeOnScreen = isDebugTab;
    this.reducedMotion = reducedMotion;
    if (isDebugTab) {
      this.ensureReady(cx);
    } else {
      this.stopOnionTimer();
    }
  }

  close(): void {
    this.activeOnScreen = false;
    this.requestSeq += 1;
    this.onionRequestSeq += 1;
    this.stopOnionTimer();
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
    if (
      this.state.section === 'onion' &&
      (needsOnionRegen(action) ||
        action.type === 'set-onion-stress-count' ||
        (this.onionBundle === null && !this.onionLoading))
    ) {
      this.ensureOnionReady(cx);
    }
    if (needsOnionTimerSync(action)) {
      this.syncOnionTimer(cx);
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
      onionBundle: this.onionBundle,
      onionStressBundle: this.onionStressBundle,
      onionMeasurements: [...this.onionMeasurementMap.values()],
      onionLoading: this.onionLoading,
      onionProgress: this.onionProgress,
      loading: this.loading,
      error: this.error,
      encoderSummary: formatPngEncoderSummary(getPngEncoderDiagnostics()),
      surfaceGenCount: this.surfaceGenCount,
      reducedMotion,
      fpsMonitorZone: this.state.showFps ? fps_monitor() : null,
      onDispatch: (action, actionCx) => this.handleAction(action, actionCx),
    });
  }

  private ensureOnionReady(cx: Context | AsyncContext): void {
    if (isChecking()) return;
    const { seed, biome } = this.state.spec;
    const targetSize = this.state.onionSize;
    const targetFrames = this.state.onionFrameCount;
    const wantStress32 = this.state.onionStressCount > 1 && targetSize !== 32;
    const wantKey = onionFrameSetKey({ seed, biome }, targetSize, targetFrames);
    const stressKey = onionFrameSetKey({ seed, biome }, 32, targetFrames);

    const heroCurrent = this.onionBundle?.key === wantKey;
    const stressCurrent = !wantStress32 || this.onionStressBundle?.key === stressKey;
    if (heroCurrent && stressCurrent) return;

    const seq = ++this.onionRequestSeq;
    this.onionLoading = true;
    this.onionProgress = `Building ${targetFrames} frames @ ${targetSize} px (0/${targetFrames})...`;
    cx.spawn(async (asyncCx) => {
      try {
        const yieldTurn = () => asyncCx.sleep(1);
        const isCancelled = () => seq !== this.onionRequestSeq;

        if (!heroCurrent) {
          const hero = await this.bodyAssetStore.prepareOnionFrameSet(
            { seed, biome },
            targetSize,
            targetFrames,
            yieldTurn,
            (done, total) => {
              if (isCancelled()) return;
              this.onionProgress = `Building ${total} frames @ ${targetSize} px (${done}/${total})...`;
              if (done === total || done % 2 === 0) asyncCx.notify();
            },
            isCancelled,
          );
          if (isCancelled()) return;
          if (hero !== null) {
            this.onionBundle = hero;
            this.onionMeasurementMap.set(`${hero.size}x${hero.frameCount}`, hero.measurement);
            if (hero.size === 32) this.onionStressBundle = hero;
          }
        }

        if (wantStress32 && !stressCurrent) {
          this.onionProgress = `Building ${targetFrames} stress frames @ 32 px...`;
          asyncCx.notify();
          const stress32 = await this.bodyAssetStore.prepareOnionFrameSet(
            { seed, biome },
            32,
            targetFrames,
            yieldTurn,
            undefined,
            isCancelled,
          );
          if (isCancelled()) return;
          if (stress32 !== null) {
            this.onionStressBundle = stress32;
            this.onionMeasurementMap.set(
              `${stress32.size}x${stress32.frameCount}`,
              stress32.measurement,
            );
          }
        }

        if (isCancelled()) return;
        this.onionLoading = false;
        this.onionProgress = null;
        asyncCx.notify();
      } catch (err) {
        if (seq !== this.onionRequestSeq) return;
        this.onionLoading = false;
        this.onionProgress = null;
        this.error = `Onion frame-set build failed: ${String(err)}`;
        asyncCx.notify();
      }
    });
  }

  private stopOnionTimer(): void {
    this.onionTickTask?.cancel();
    this.onionTickTask = null;
  }

  private syncOnionTimer(cx: Context | AsyncContext): void {
    this.stopOnionTimer();
    const shouldRun =
      this.activeOnScreen &&
      this.state.section === 'onion' &&
      this.state.onionMotion !== 'stopped' &&
      !this.reducedMotion &&
      !isChecking();
    if (!shouldRun) return;

    const intervalMs = Math.max(40, Math.round(1000 / this.state.onionTickRateHz));
    this.onionTickTask = cx.timer.every(intervalMs, (tickCx) => {
      if (!isWindowVisible()) return;
      if (this.state.section !== 'onion' || this.state.onionMotion === 'stopped') {
        this.stopOnionTimer();
        return;
      }
      this.state = reduceDebugState(this.state, { type: 'onion-tick' });
      tickCx.notify();
    });
  }
}
