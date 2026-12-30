/**
 * Pure state and reducer for the Debug screen.
 * Separates surface-regenerating changes (seed, biome, rings) from live opacity/motion changes
 * (contextShare, modelSize, tokenRate, moonCount) and Onion nested-sphere playback controls.
 */

import {
  DEFAULT_GENERATED_BODY_SPEC,
  type GeneratedBodyBiome,
  type GeneratedBodySpec,
  type GeneratedModelSizeBand,
  type OnionFrameCount,
  type OnionMotionMode,
  type OnionSizePx,
  type OnionTickRateHz,
} from './spec.ts';

type DebugSection = 'bodies' | 'motion' | 'stress' | 'onion';

export type DebugStressCount = 1 | 20 | 200;

export const DEBUG_STRESS_COUNTS: readonly DebugStressCount[] = [1, 20, 200];

export interface DebugScreenState {
  readonly spec: GeneratedBodySpec;
  readonly section: DebugSection;
  readonly moonCount: number;
  readonly stressCount: DebugStressCount;
  readonly stressPulse: boolean;
  readonly showFps: boolean;
  readonly liveUpdatesWithoutRegen: number;
  readonly onionSize: OnionSizePx;
  readonly onionFrameCount: OnionFrameCount;
  readonly onionTickRateHz: OnionTickRateHz;
  readonly onionMotion: OnionMotionMode;
  readonly onionStressCount: DebugStressCount;
  readonly onionShowSurface: boolean;
  readonly onionShowDecal: boolean;
  readonly onionShowClouds: boolean;
  readonly onionShowMoons: boolean;
  readonly onionTick: number;
}

export type DebugAction =
  | { readonly type: 'set-section'; readonly section: DebugSection }
  | { readonly type: 'set-seed'; readonly seed: number }
  | { readonly type: 'step-seed'; readonly delta: number }
  | { readonly type: 'set-biome'; readonly biome: GeneratedBodyBiome }
  | { readonly type: 'toggle-rings' }
  | { readonly type: 'set-context-share'; readonly contextShare: number | null }
  | { readonly type: 'set-model-size'; readonly modelSize: GeneratedModelSizeBand | null }
  | { readonly type: 'set-token-rate'; readonly tokenRate: number | null }
  | { readonly type: 'set-moon-count'; readonly count: number }
  | { readonly type: 'set-stress-count'; readonly count: DebugStressCount }
  | { readonly type: 'toggle-stress-pulse' }
  | { readonly type: 'toggle-fps' }
  | { readonly type: 'set-onion-size'; readonly size: OnionSizePx }
  | { readonly type: 'set-onion-frames'; readonly frameCount: OnionFrameCount }
  | { readonly type: 'set-onion-rate'; readonly tickRateHz: OnionTickRateHz }
  | { readonly type: 'set-onion-motion'; readonly mode: OnionMotionMode }
  | { readonly type: 'set-onion-stress-count'; readonly count: DebugStressCount }
  | {
      readonly type: 'toggle-onion-layer';
      readonly layer: 'surface' | 'decal' | 'clouds' | 'moons';
    }
  | { readonly type: 'onion-tick' };

export function createInitialDebugState(): DebugScreenState {
  return {
    spec: { ...DEFAULT_GENERATED_BODY_SPEC },
    section: 'bodies',
    moonCount: 3,
    stressCount: 20,
    stressPulse: true,
    showFps: false,
    liveUpdatesWithoutRegen: 0,
    onionSize: 96,
    onionFrameCount: 16,
    onionTickRateHz: 4,
    onionMotion: 'all',
    onionStressCount: 1,
    onionShowSurface: true,
    onionShowDecal: true,
    onionShowClouds: true,
    onionShowMoons: true,
    onionTick: 0,
  };
}

/** True when `action` changes surface geometry/pixels and requires static PNG regeneration. */
export function needsSurfaceRegen(action: DebugAction): boolean {
  return (
    action.type === 'set-seed' ||
    action.type === 'step-seed' ||
    action.type === 'set-biome' ||
    action.type === 'toggle-rings'
  );
}

/** True when `action` changes the Onion frame-set key and requires rebuilding rotation frames. */
export function needsOnionRegen(action: DebugAction): boolean {
  return (
    action.type === 'set-seed' ||
    action.type === 'step-seed' ||
    action.type === 'set-biome' ||
    action.type === 'set-onion-size' ||
    action.type === 'set-onion-frames' ||
    (action.type === 'set-section' && action.section === 'onion')
  );
}

/** True when `action` changes the Onion playback timer schedule (start/stop/rate). */
export function needsOnionTimerSync(action: DebugAction): boolean {
  return (
    action.type === 'set-section' ||
    action.type === 'set-onion-rate' ||
    action.type === 'set-onion-motion'
  );
}

/** Pure state transition for the Debug screen. */
export function reduceDebugState(state: DebugScreenState, action: DebugAction): DebugScreenState {
  switch (action.type) {
    case 'set-section':
      return {
        ...state,
        section: action.section,
        showFps: action.section === 'stress' || action.section === 'onion' ? true : state.showFps,
      };
    case 'set-seed':
      return {
        ...state,
        spec: { ...state.spec, seed: Math.max(1, Math.trunc(action.seed)) },
      };
    case 'step-seed':
      return {
        ...state,
        spec: { ...state.spec, seed: Math.max(1, state.spec.seed + Math.trunc(action.delta)) },
      };
    case 'set-biome':
      return {
        ...state,
        spec: { ...state.spec, biome: action.biome },
      };
    case 'toggle-rings':
      return {
        ...state,
        spec: { ...state.spec, rings: !state.spec.rings },
      };
    case 'set-context-share':
      return {
        ...state,
        spec: { ...state.spec, contextShare: action.contextShare },
        liveUpdatesWithoutRegen: state.liveUpdatesWithoutRegen + 1,
      };
    case 'set-model-size':
      return {
        ...state,
        spec: { ...state.spec, modelSize: action.modelSize },
        liveUpdatesWithoutRegen: state.liveUpdatesWithoutRegen + 1,
      };
    case 'set-token-rate':
      return {
        ...state,
        spec: { ...state.spec, tokenRate: action.tokenRate },
        liveUpdatesWithoutRegen: state.liveUpdatesWithoutRegen + 1,
      };
    case 'set-moon-count':
      return {
        ...state,
        moonCount: Math.max(0, Math.min(6, Math.trunc(action.count))),
      };
    case 'set-stress-count':
      return {
        ...state,
        stressCount: action.count,
      };
    case 'toggle-stress-pulse':
      return {
        ...state,
        stressPulse: !state.stressPulse,
      };
    case 'toggle-fps':
      return {
        ...state,
        showFps: !state.showFps,
      };
    case 'set-onion-size':
      return {
        ...state,
        onionSize: action.size,
      };
    case 'set-onion-frames':
      return {
        ...state,
        onionFrameCount: action.frameCount,
        onionTick: 0,
      };
    case 'set-onion-rate':
      return {
        ...state,
        onionTickRateHz: action.tickRateHz,
      };
    case 'set-onion-motion':
      return {
        ...state,
        onionMotion: action.mode,
      };
    case 'set-onion-stress-count':
      return {
        ...state,
        onionStressCount: action.count,
      };
    case 'toggle-onion-layer':
      return {
        ...state,
        onionShowSurface:
          action.layer === 'surface' ? !state.onionShowSurface : state.onionShowSurface,
        onionShowDecal: action.layer === 'decal' ? !state.onionShowDecal : state.onionShowDecal,
        onionShowClouds: action.layer === 'clouds' ? !state.onionShowClouds : state.onionShowClouds,
        onionShowMoons: action.layer === 'moons' ? !state.onionShowMoons : state.onionShowMoons,
      };
    case 'onion-tick':
      return {
        ...state,
        onionTick: (state.onionTick + 1) % 1_000_000,
      };
  }
}
