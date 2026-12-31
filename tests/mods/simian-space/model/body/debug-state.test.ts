import { describe, expect, test } from 'bun:test';
import {
  createInitialDebugState,
  needsLiveMapRegen,
  needsLiveTimerSync,
  needsSurfaceRegen,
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
});
