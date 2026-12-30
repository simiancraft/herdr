import { describe, expect, test } from 'bun:test';
import {
  createInitialDebugState,
  needsOnionRegen,
  needsOnionTimerSync,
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

  test('live edits increment zero-regen counter and stress section enables FPS HUD', () => {
    let state = createInitialDebugState();
    expect(state.section).toBe('bodies');
    expect(state.showFps).toBe(false);

    state = reduceDebugState(state, { type: 'set-context-share', contextShare: 1 });
    state = reduceDebugState(state, { type: 'set-model-size', modelSize: null });
    state = reduceDebugState(state, { type: 'set-token-rate', tokenRate: null });
    expect(state.liveUpdatesWithoutRegen).toBe(3);
    expect(state.spec.contextShare).toBe(1);
    expect(state.spec.modelSize).toBeNull();
    expect(state.spec.tokenRate).toBeNull();

    state = reduceDebugState(state, { type: 'step-seed', delta: -100 });
    expect(state.spec.seed).toBe(1);

    state = reduceDebugState(state, { type: 'set-moon-count', count: 99 });
    expect(state.moonCount).toBe(6);

    state = reduceDebugState(state, { type: 'set-section', section: 'stress' });
    expect(state.section).toBe('stress');
    expect(state.showFps).toBe(true);
  });

  test('onion controls update frame count, size, tick rate, motion mode, layer toggles, and timer triggers', () => {
    expect(needsOnionRegen({ type: 'set-onion-frames', frameCount: 24 })).toBe(true);
    expect(needsOnionRegen({ type: 'set-onion-size', size: 256 })).toBe(true);
    expect(needsOnionRegen({ type: 'set-section', section: 'onion' })).toBe(true);
    expect(needsOnionRegen({ type: 'set-onion-rate', tickRateHz: 12 })).toBe(false);
    expect(needsOnionTimerSync({ type: 'set-onion-rate', tickRateHz: 8 })).toBe(true);
    expect(needsOnionTimerSync({ type: 'set-onion-motion', mode: 'stopped' })).toBe(true);

    let state = createInitialDebugState();
    state = reduceDebugState(state, { type: 'set-section', section: 'onion' });
    expect(state.section).toBe('onion');
    expect(state.showFps).toBe(true);

    state = reduceDebugState(state, { type: 'set-onion-frames', frameCount: 48 });
    state = reduceDebugState(state, { type: 'set-onion-size', size: 32 });
    state = reduceDebugState(state, { type: 'set-onion-rate', tickRateHz: 12 });
    state = reduceDebugState(state, { type: 'set-onion-motion', mode: 'moons-only' });
    state = reduceDebugState(state, { type: 'set-onion-stress-count', count: 200 });
    state = reduceDebugState(state, { type: 'toggle-onion-layer', layer: 'decal' });
    state = reduceDebugState(state, { type: 'onion-tick' });

    expect(state.onionFrameCount).toBe(48);
    expect(state.onionSize).toBe(32);
    expect(state.onionTickRateHz).toBe(12);
    expect(state.onionMotion).toBe('moons-only');
    expect(state.onionStressCount).toBe(200);
    expect(state.onionShowDecal).toBe(false);
    expect(state.onionTick).toBe(1);
  });
});
