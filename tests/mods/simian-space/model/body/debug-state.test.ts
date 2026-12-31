import { describe, expect, test } from 'bun:test';
import {
  createInitialDebugState,
  needsLiveMapRegen,
  needsLiveTimerSync,
  needsSurfaceRegen,
  needsSvgWeatherTimerSync,
  needsTurningTimerSync,
  reduceDebugState,
} from '../../../../../src/mods/simian-space/model/body/debug-state.ts';

describe('debug screen state reducer', () => {
  test('distinguishes surface-regenerating actions from live opacity and motion updates', () => {
    expect(needsSurfaceRegen({ type: 'set-seed', seed: 7 })).toBe(true);
    expect(needsSurfaceRegen({ type: 'step-seed', delta: 1 })).toBe(true);
    expect(needsSurfaceRegen({ type: 'set-biome', biome: 'arid' })).toBe(true);
    expect(needsSurfaceRegen({ type: 'toggle-rings' })).toBe(true);

    expect(needsSurfaceRegen({ type: 'set-context-share', contextShare: 0.85 })).toBe(false);
    expect(needsSurfaceRegen({ type: 'set-model-size', modelSize: null })).toBe(false);
    expect(needsSurfaceRegen({ type: 'set-token-rate', tokenRate: 0 })).toBe(false);
    expect(needsSurfaceRegen({ type: 'set-moon-count', count: 6 })).toBe(false);
    expect(needsSurfaceRegen({ type: 'set-section', section: 'stress' })).toBe(false);
  });

  test('defaults to svg-planet, updates live spec fields, and enables FPS HUD on stress', () => {
    let state = createInitialDebugState();
    expect(state.section).toBe('svg-planet');
    expect(state.showFps).toBe(false);

    state = reduceDebugState(state, { type: 'set-context-share', contextShare: 1 });
    state = reduceDebugState(state, { type: 'set-model-size', modelSize: null });
    state = reduceDebugState(state, { type: 'set-token-rate', tokenRate: null });
    expect(state.spec.contextShare).toBe(1);
    expect(state.spec.modelSize).toBeNull();
    expect(state.spec.tokenRate).toBeNull();

    state = reduceDebugState(state, { type: 'step-seed', delta: -100 });
    expect(state.spec.seed).toBe(1);

    state = reduceDebugState(state, { type: 'set-moon-count', count: 99 });
    expect(state.moonCount).toBe(6);

    state = reduceDebugState(state, { type: 'set-section', section: 'motion' });
    expect(state.section).toBe('motion');

    state = reduceDebugState(state, { type: 'set-section', section: 'stress' });
    expect(state.section).toBe('stress');
    expect(state.showFps).toBe(true);
  });

  test('live sphere controls update fps, drawn size, map resolution, playback, and rotation angle', () => {
    expect(needsLiveMapRegen({ type: 'set-live-map-res', resolution: '512x256' })).toBe(true);
    expect(needsLiveMapRegen({ type: 'set-section', section: 'live-sphere' })).toBe(true);
    expect(needsLiveMapRegen({ type: 'set-live-size', size: 96 })).toBe(false);
    expect(needsLiveMapRegen({ type: 'set-live-fps', fps: 60 })).toBe(false);
    expect(needsLiveTimerSync({ type: 'set-live-fps', fps: 60 })).toBe(true);
    expect(needsLiveTimerSync({ type: 'toggle-live-play' })).toBe(true);

    let state = createInitialDebugState();
    state = reduceDebugState(state, { type: 'set-section', section: 'live-sphere' });
    expect(state.section).toBe('live-sphere');
    expect(state.showFps).toBe(true);

    state = reduceDebugState(state, { type: 'set-live-size', size: 96 });
    state = reduceDebugState(state, { type: 'set-live-fps', fps: 60 });
    state = reduceDebugState(state, { type: 'set-live-map-res', resolution: '512x256' });
    state = reduceDebugState(state, { type: 'set-live-count', count: 20 });
    state = reduceDebugState(state, { type: 'toggle-live-play' });
    state = reduceDebugState(state, { type: 'toggle-live-glow' });
    const startAngle = state.liveSphereAngleRad;
    state = reduceDebugState(state, { type: 'live-tick', deltaRad: 0.5 });

    expect(state.liveSphereSize).toBe(96);
    expect(state.liveSphereFps).toBe(60);
    expect(state.liveMapResolution).toBe('512x256');
    expect(state.liveSphereCount).toBe(20);
    expect(state.liveSpherePlaying).toBe(false);
    expect(state.liveGlowEnabled).toBe(false);
    expect(state.liveSphereAngleRad).toBeCloseTo(startAngle + 0.5, 6);
  });

  test('SVG planet controls update world, glow, moving weather (enabling FPS HUD), and per-size step rates', () => {
    expect(needsSvgWeatherTimerSync({ type: 'set-svg-world', world: 'arid' })).toBe(true);
    expect(needsSvgWeatherTimerSync({ type: 'set-svg-weather-moving', moving: true })).toBe(true);
    expect(needsSvgWeatherTimerSync({ type: 'set-svg-weather-rate', size: 256, rateHz: 12 })).toBe(
      true,
    );
    expect(needsSvgWeatherTimerSync({ type: 'toggle-svg-glow' })).toBe(false);

    let state = createInitialDebugState();
    expect(state.svgWorld).toBe('ocean');
    expect(state.svgGlowEnabled).toBe(true);
    expect(state.svgWeatherMoving).toBe(false);
    expect(state.svgWeatherRates).toEqual({ 256: 24, 96: 24, 32: 24 });

    state = reduceDebugState(state, { type: 'set-svg-world', world: 'vesper' });
    state = reduceDebugState(state, { type: 'toggle-svg-glow' });
    state = reduceDebugState(state, { type: 'set-svg-weather-moving', moving: true });
    state = reduceDebugState(state, { type: 'set-svg-weather-speed', speed: 8 });
    state = reduceDebugState(state, { type: 'set-svg-weather-rate', size: 96, rateHz: 4 });
    state = reduceDebugState(state, { type: 'step-svg-seed-page', delta: 12 });
    state = reduceDebugState(state, { type: 'set-svg-load-mode', mode: 'distinct' });

    expect(state.svgWorld).toBe('vesper');
    expect(state.svgGlowEnabled).toBe(false);
    expect(state.svgWeatherMoving).toBe(true);
    expect(state.svgWeatherSpeed).toBe(8);
    expect(state.showFps).toBe(true);
    expect(state.svgWeatherRates[96]).toBe(4);
    expect(state.svgSeedPageStart).toBe(13);
    expect(state.svgLoadMode).toBe('distinct');

    state = reduceDebugState(state, { type: 'step-svg-seed-page', delta: -100 });
    expect(state.svgSeedPageStart).toBe(1);
  });

  test('Turning tab and Turning load test controls update playback, period, pipeline depth, and FPS HUD', () => {
    expect(needsTurningTimerSync({ type: 'set-section', section: 'turning' })).toBe(true);
    expect(needsTurningTimerSync({ type: 'toggle-turning-playing' })).toBe(true);
    expect(needsTurningTimerSync({ type: 'set-turning-period', periodSec: 6 })).toBe(true);
    expect(needsTurningTimerSync({ type: 'set-turning-pipeline-depth', depth: 2 })).toBe(true);
    expect(needsTurningTimerSync({ type: 'toggle-turning-load-playing' })).toBe(true);
    expect(needsTurningTimerSync({ type: 'toggle-svg-glow' })).toBe(false);

    let state = createInitialDebugState();
    expect(state.turningPlaying).toBe(true);
    expect(state.turningPeriodSec).toBe(20);
    expect(state.turningPipelineDepth).toBe(3);
    expect(state.turningLoadPlaying).toBe(false);

    state = reduceDebugState(state, { type: 'set-section', section: 'turning' });
    expect(state.section).toBe('turning');
    expect(state.showFps).toBe(true);

    state = reduceDebugState(state, { type: 'set-turning-period', periodSec: 6 });
    state = reduceDebugState(state, { type: 'set-turning-pipeline-depth', depth: 1 });
    state = reduceDebugState(state, { type: 'toggle-turning-playing' });
    state = reduceDebugState(state, { type: 'toggle-turning-load-playing' });
    expect(state.turningPeriodSec).toBe(6);
    expect(state.turningPipelineDepth).toBe(1);
    expect(state.turningPlaying).toBe(false);
    expect(state.turningLoadPlaying).toBe(true);
  });
});
