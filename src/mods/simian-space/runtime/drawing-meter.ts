import { fps_monitor } from 'gpui-fps';
import type { NativeElement } from 'gpui-kit';
import { RenderMeter } from '../model/render-meter.ts';
import type { UiTokens } from '../ui/tokens.ts';
import { renderHudMeterOverlay } from '../views/shell/parts/render-meter.ts';

export class DrawingMeter {
  private readonly renderMeter = new RenderMeter();
  private enabled = false;
  setFpsHudEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  isFpsHudEnabled(): boolean {
    return this.enabled;
  }

  noteCut(): void {
    this.renderMeter.noteCut();
  }

  /** Builds the shell HUD render-meter + FPS overlay callback when FPS HUD is enabled. */
  hudOverlayBuilder(
    t: UiTokens,
    renderT0: number,
    canvasMs: number,
    inspectorMs: number,
  ):
    | ((chrome: {
        readonly topBarMs: number;
        readonly railMs: number;
        readonly bottomBarMs: number;
      }) => NativeElement)
    | undefined {
    if (!this.enabled) return undefined;
    return (chrome) => {
      const now = Date.now();
      const snapshot = this.renderMeter.record(
        {
          totalMs: now - renderT0,
          zones: {
            canvas: canvasMs,
            inspector: inspectorMs,
            topBar: chrome.topBarMs,
            rail: chrome.railMs,
            bottomBar: chrome.bottomBarMs,
          },
        },
        now,
      );
      return renderHudMeterOverlay({ t, snapshot, fpsMonitor: fps_monitor() });
    };
  }
}
