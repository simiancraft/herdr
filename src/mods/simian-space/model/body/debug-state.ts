/**
 * Pure state and reducer for the Debug screen.
 * Separates surface-regenerating changes (seed, biome, rings) from live opacity/motion changes
 * (contextShare, modelSize, tokenRate, moonCount) and Live sphere controls.
 */

import {
  DEFAULT_GENERATED_BODY_SPEC,
  type GeneratedBodyBiome,
  type GeneratedBodySpec,
  type GeneratedModelSizeBand,
  type LiveMapResolution,
  type LiveSphereFps,
  type LiveSphereSizePx,
} from './spec.ts';

type DebugSection = 'bodies' | 'motion' | 'stress' | 'live-sphere';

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
  readonly liveSphereSize: LiveSphereSizePx;
  readonly liveSphereFps: LiveSphereFps;
  readonly liveMapResolution: LiveMapResolution;
  readonly liveSpherePlaying: boolean;
  readonly liveGlowEnabled: boolean;
  readonly liveSphereAngleRad: number;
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
  | { readonly type: 'set-live-size'; readonly size: LiveSphereSizePx }
  | { readonly type: 'set-live-fps'; readonly fps: LiveSphereFps }
  | { readonly type: 'set-live-map-res'; readonly resolution: LiveMapResolution }
  | { readonly type: 'toggle-live-play' }
  | { readonly type: 'toggle-live-glow' }
  | { readonly type: 'live-tick'; readonly deltaRad: number };

export function createInitialDebugState(): DebugScreenState {
  return {
    spec: { ...DEFAULT_GENERATED_BODY_SPEC },
    section: 'bodies',
    moonCount: 3,
    stressCount: 20,
    stressPulse: true,
    showFps: false,
    liveUpdatesWithoutRegen: 0,
    liveSphereSize: 256,
    liveSphereFps: 30,
    liveMapResolution: '256x128',
    liveSpherePlaying: true,
    liveGlowEnabled: true,
    liveSphereAngleRad: 0.45,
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

/** True when `action` requires regenerating the equirectangular diffuse map for Live sphere. */
export function needsLiveMapRegen(action: DebugAction): boolean {
  return (
    action.type === 'set-seed' ||
    action.type === 'step-seed' ||
    action.type === 'set-biome' ||
    action.type === 'set-live-map-res' ||
    (action.type === 'set-section' && action.section === 'live-sphere')
  );
}

/** True when `action` changes the Live sphere repaint timer schedule (start/stop/rate). */
export function needsLiveTimerSync(action: DebugAction): boolean {
  return (
    action.type === 'set-section' ||
    action.type === 'set-live-fps' ||
    action.type === 'toggle-live-play'
  );
}

/** Pure state transition for the Debug screen. */
export function reduceDebugState(state: DebugScreenState, action: DebugAction): DebugScreenState {
  switch (action.type) {
    case 'set-section':
      return {
        ...state,
        section: action.section,
        showFps:
          action.section === 'stress' || action.section === 'live-sphere' ? true : state.showFps,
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
    case 'set-live-size':
      return {
        ...state,
        liveSphereSize: action.size,
      };
    case 'set-live-fps':
      return {
        ...state,
        liveSphereFps: action.fps,
      };
    case 'set-live-map-res':
      return {
        ...state,
        liveMapResolution: action.resolution,
      };
    case 'toggle-live-play':
      return {
        ...state,
        liveSpherePlaying: !state.liveSpherePlaying,
      };
    case 'toggle-live-glow':
      return {
        ...state,
        liveGlowEnabled: !state.liveGlowEnabled,
      };
    case 'live-tick': {
      const twoPi = Math.PI * 2;
      const next = (state.liveSphereAngleRad + action.deltaRad) % twoPi;
      return {
        ...state,
        liveSphereAngleRad: next < 0 ? next + twoPi : next,
      };
    }
  }
}
