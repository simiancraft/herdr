import { describe, expect, test } from 'bun:test';
import {
  formatRenderMeterLabel,
  RENDER_METER_AMBER_MS,
  RENDER_METER_RED_MS,
  RENDER_METER_WINDOW_MS,
  RenderMeter,
  renderMeterToneFor,
} from '../../../../src/mods/simian-space/model/render-meter.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  measureRender,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');
const { div } = await import('gpui-kit');
const { renderHudMeterOverlay } = await importMod<{
  renderHudMeterOverlay: (props: Record<string, unknown>) => RecordedNode;
}>('views/shell/parts/render-meter.ts');

describe('RenderMeter rolling 5-second tracker and HUD pill', () => {
  test('classifies ok (<=16ms), amber (>16ms), and red (>35ms) and tracks 5-second worst + worst zone', () => {
    expect(renderMeterToneFor(0)).toBe('ok');
    expect(renderMeterToneFor(RENDER_METER_AMBER_MS)).toBe('ok');
    expect(renderMeterToneFor(RENDER_METER_AMBER_MS + 0.1)).toBe('amber');
    expect(renderMeterToneFor(RENDER_METER_RED_MS)).toBe('amber');
    expect(renderMeterToneFor(RENDER_METER_RED_MS + 0.1)).toBe('red');

    const meter = new RenderMeter();
    const s1 = meter.record(
      {
        totalMs: 4.2,
        zones: { canvas: 2.5, inspector: 0.8, rail: 0.5, topBar: 0.2, bottomBar: 0.2 },
      },
      1000,
    );
    expect(s1.lastMs).toBeCloseTo(4.2, 4);
    expect(s1.worst5sMs).toBeCloseTo(4.2, 4);
    expect(s1.worstZone).toBe('canvas');
    expect(s1.tone).toBe('ok');

    // Spike into amber attributed to inspector
    const s2 = meter.record(
      {
        totalMs: 22.5,
        zones: { canvas: 6.0, inspector: 14.0, rail: 1.0, topBar: 0.8, bottomBar: 0.7 },
      },
      2000,
    );
    expect(s2.worst5sMs).toBeCloseTo(22.5, 4);
    expect(s2.worstZone).toBe('inspector');
    expect(s2.tone).toBe('amber');

    // Fast render inside 5 s window keeps the amber peak visible
    const s3 = meter.record(
      {
        totalMs: 3.1,
        zones: { canvas: 2.0, inspector: 0.4, rail: 0.3, topBar: 0.2, bottomBar: 0.2 },
      },
      4500,
    );
    expect(s3.lastMs).toBeCloseTo(3.1, 4);
    expect(s3.worst5sMs).toBeCloseTo(22.5, 4);
    expect(s3.worstZone).toBe('inspector');
    expect(s3.tone).toBe('amber');

    // After 5 s window expires, peak drops back to ok
    const s4 = meter.record(
      {
        totalMs: 2.0,
        zones: { canvas: 0.4, inspector: 0.1, rail: 1.2, topBar: 0.2, bottomBar: 0.1 },
      },
      2000 + RENDER_METER_WINDOW_MS + 100,
    );
    expect(s4.worst5sMs).toBeCloseTo(3.1, 4);
    expect(s4.tone).toBe('ok');

    // Red spike > 35 ms
    const s5 = meter.record(
      {
        totalMs: 41.0,
        zones: { canvas: 38.0, inspector: 1.0, rail: 1.0, topBar: 0.5, bottomBar: 0.5 },
      },
      8000,
    );
    expect(s5.tone).toBe('red');
    expect(s5.worstZone).toBe('canvas');
    expect(formatRenderMeterLabel(s5)).toBe('JS  41.0 ms · 5s  41.0 ms · canvas    ');
  });

  test('keeps count of the renders the host cut short', () => {
    const meter = new RenderMeter();
    expect(meter.snapshot(0).cut).toBe(0);
    meter.noteCut();
    meter.noteCut();
    expect(meter.snapshot(60_000).cut).toBe(2);
  });

  test('renders fixed-width meter pill with and without the native monitor', () => {
    const t = uiTokens();
    const snap = {
      lastMs: 18.4,
      worst5sMs: 18.4,
      worstZone: 'canvas' as const,
      worstZoneMs: 14.0,
      tone: 'amber' as const,
      cut: 0,
    };

    const meterOnly = measureRender(() => renderHudMeterOverlay({ t, snapshot: snap })).result;
    expect(findById(meterOnly, 'shell-render-hud')).not.toBeNull();
    expect(findById(meterOnly, 'shell-render-meter')).not.toBeNull();
    expect(collectText(meterOnly).join(' ')).toContain('JS  18.4 ms');

    const otherOverlay = measureRender(() =>
      renderHudMeterOverlay({ t, snapshot: snap, fpsMonitor: div().id('fps-stub') }),
    ).result;
    expect(findById(otherOverlay, 'shell-render-hud')).not.toBeNull();
    expect(findById(otherOverlay, 'shell-render-meter')).not.toBeNull();
    expect(findById(otherOverlay, 'fps-stub')).not.toBeNull();
    // Full HUD includes both fps_monitor and the meter pill
    expect(otherOverlay.childNodes.length).toBe(2);
  });
});

test('drawing times switch controls the shell overlay across screens', async () => {
  const { DrawingMeter } = await importMod<{
    DrawingMeter: new () => {
      setFpsHudEnabled(value: boolean): void;
      hudOverlayBuilder(
        t: unknown,
        start: number,
        canvas: number,
        inspector: number,
      ): ((zones: Record<string, number>) => RecordedNode) | undefined;
    };
  }>('runtime/drawing-meter.ts');
  const meter = new DrawingMeter();
  const overlay = () => meter.hudOverlayBuilder(uiTokens(), Date.now(), 2, 1);
  expect(overlay()).toBeUndefined();
  meter.setFpsHudEnabled(true);
  const build = overlay();
  if (!build) throw new Error('Missing overlay');
  const tree = build({ topBarMs: 1, railMs: 0, bottomBarMs: 0 });
  expect(findById(tree, 'shell-render-meter')).not.toBeNull();
  meter.setFpsHudEnabled(false);
  expect(overlay()).toBeUndefined();
});
