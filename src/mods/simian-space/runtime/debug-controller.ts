import { fps_monitor } from 'gpui-fps';
import type { AsyncContext, Context, NativeElement } from 'gpui-kit';
import { GeneratedBodyAssetStore } from '../io/body-assets.ts';
import { isChecking } from '../io/herdr.ts';
import {
  createInitialDebugState,
  type DebugAction,
  type DebugScreenState,
  needsSurfaceRegen,
  reduceDebugState,
} from '../model/body/debug-state.ts';
import { GENERATED_BIOMES, type GeneratedBodyBundle } from '../model/body/spec.ts';
import { formatPngEncoderSummary, getPngEncoderDiagnostics } from '../model/body/zlib-codec.ts';
import type { UiTokens } from '../ui/tokens.ts';
import { renderDebugTab } from '../views/debug/index.ts';

const STRESS_SURFACE_COUNT = 10;
const STRESS_SURFACE_SEED_BASE = 100;
const STRESS_SURFACE_SEED_STEP = 37;
const STRESS_SURFACE_SIZE_PX = 32;

/**
 * Owns Debug screen state and sequence-guarded async procedural body asset generation.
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

  ensureReady(cx: Context | AsyncContext): void {
    if (this.bundle === null && !this.loading) {
      this.triggerRegen(cx);
    }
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
    this.state = reduceDebugState(this.state, action);
    if (needsSurfaceRegen(action) || (this.bundle === null && !this.loading)) {
      this.triggerRegen(cx);
    }
    cx.notify();
  }

  renderCanvas(t: UiTokens, reducedMotion: boolean): NativeElement {
    return renderDebugTab({
      t,
      state: this.state,
      bundle: this.bundle,
      stressSurfacePaths: this.stressPaths,
      loading: this.loading,
      error: this.error,
      encoderSummary: formatPngEncoderSummary(getPngEncoderDiagnostics()),
      surfaceGenCount: this.surfaceGenCount,
      reducedMotion,
      fpsMonitorZone: this.state.showFps ? fps_monitor() : null,
      onDispatch: (action, actionCx) => this.handleAction(action, actionCx),
    });
  }
}
