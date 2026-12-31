/**
 * Pure state and reducer for the Debug screen.
 * Tracks the active tab (`svg-planet`, `live-sphere`, `motion`, `stress`) and the controls
 * driving each comparison and load-test view.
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
import {
  DEFAULT_SVG_PLANET_WORLD,
  DEFAULT_SVG_WEATHER_RATES,
  DEFAULT_TURNING_PERIOD_SEC,
  DEFAULT_TURNING_PIPELINE_DEPTH,
  type SvgLoadTestMode,
  type SvgPlanetSizePx,
  type SvgPlanetWorldId,
  type SvgWeatherSpeed,
  type TurningPeriodSec,
  type TurningPipelineDepth,
} from './svg-planet-adapter.ts';

type DebugSection = 'identities' | 'svg-planet' | 'live-sphere' | 'motion' | 'stress' | 'turning';

export type DebugStressCount = 1 | 20 | 200;

export const DEBUG_STRESS_COUNTS: readonly DebugStressCount[] = [1, 20, 200];

export interface DebugScreenState {
  readonly identityPage: number;
  readonly identityLocal: boolean;
  readonly identityContext: number | null;
  readonly spec: GeneratedBodySpec;
  readonly section: DebugSection;
  readonly svgWorld: SvgPlanetWorldId;
  readonly svgGlowEnabled: boolean;
  readonly svgWeatherMoving: boolean;
  readonly svgWeatherSpeed: SvgWeatherSpeed;
  readonly svgWeatherRates: Readonly<Record<SvgPlanetSizePx, number>>;
  readonly svgSeedPageStart: number;
  readonly svgLoadMode: SvgLoadTestMode;
  readonly turningPlaying: boolean;
  readonly turningPeriodSec: TurningPeriodSec;
  readonly turningPipelineDepth: TurningPipelineDepth;
  readonly turningLoadPlaying: boolean;
  readonly moonCount: number;
  readonly stressCount: DebugStressCount;
  readonly stressPulse: boolean;
  readonly showFps: boolean;
  readonly liveSphereSize: LiveSphereSizePx;
  readonly liveSphereFps: LiveSphereFps;
  readonly liveMapResolution: LiveMapResolution;
  readonly liveSphereCount: DebugStressCount;
  readonly liveSpherePlaying: boolean;
  readonly liveGlowEnabled: boolean;
  readonly liveSphereAngleRad: number;
}

export type DebugAction =
  | { readonly type: 'identity-page'; readonly index: number }
  | { readonly type: 'identity-list'; readonly local: boolean }
  | { readonly type: 'identity-context'; readonly value: number | null }
  | { readonly type: 'set-section'; readonly section: DebugSection }
  | { readonly type: 'set-svg-world'; readonly world: SvgPlanetWorldId }
  | { readonly type: 'toggle-svg-glow' }
  | { readonly type: 'set-svg-weather-moving'; readonly moving: boolean }
  | { readonly type: 'set-svg-weather-speed'; readonly speed: SvgWeatherSpeed }
  | {
      readonly type: 'set-svg-weather-rate';
      readonly size: SvgPlanetSizePx;
      readonly rateHz: number;
    }
  | { readonly type: 'step-svg-seed-page'; readonly delta: number }
  | { readonly type: 'set-svg-load-mode'; readonly mode: SvgLoadTestMode }
  | { readonly type: 'toggle-turning-playing' }
  | { readonly type: 'set-turning-period'; readonly periodSec: TurningPeriodSec }
  | { readonly type: 'set-turning-pipeline-depth'; readonly depth: TurningPipelineDepth }
  | { readonly type: 'toggle-turning-load-playing' }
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
  | { readonly type: 'set-live-count'; readonly count: DebugStressCount }
  | { readonly type: 'toggle-live-play' }
  | { readonly type: 'toggle-live-glow' }
  | { readonly type: 'live-tick'; readonly deltaRad: number };

export function createInitialDebugState(): DebugScreenState {
  return {
    identityPage: 0,
    identityLocal: false,
    identityContext: null,
    spec: { ...DEFAULT_GENERATED_BODY_SPEC },
    section: 'svg-planet',
    svgWorld: DEFAULT_SVG_PLANET_WORLD,
    svgGlowEnabled: true,
    svgWeatherMoving: false,
    svgWeatherSpeed: 1,
    svgWeatherRates: { ...DEFAULT_SVG_WEATHER_RATES },
    svgSeedPageStart: 1,
    svgLoadMode: 'presets',
    turningPlaying: true,
    turningPeriodSec: DEFAULT_TURNING_PERIOD_SEC,
    turningPipelineDepth: DEFAULT_TURNING_PIPELINE_DEPTH,
    turningLoadPlaying: false,
    moonCount: 3,
    stressCount: 20,
    stressPulse: true,
    showFps: false,
    liveSphereSize: 256,
    liveSphereFps: 30,
    liveMapResolution: '256x128',
    liveSphereCount: 1,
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

/** True when `action` changes the SVG weather motion timer schedule. */
export function needsSvgWeatherTimerSync(action: DebugAction): boolean {
  return (
    action.type === 'set-section' ||
    action.type === 'set-svg-world' ||
    action.type === 'set-svg-weather-moving' ||
    action.type === 'set-svg-weather-speed' ||
    action.type === 'set-svg-weather-rate'
  );
}

/** True when `action` changes the Turning tab or Turning load-test timer/pipeline schedule. */
export function needsTurningTimerSync(action: DebugAction): boolean {
  return (
    action.type === 'set-section' ||
    action.type === 'set-svg-world' ||
    action.type === 'toggle-turning-playing' ||
    action.type === 'set-turning-period' ||
    action.type === 'set-turning-pipeline-depth' ||
    action.type === 'toggle-turning-load-playing' ||
    action.type === 'set-stress-count'
  );
}

/** Pure state transition for the Debug screen. */
export function reduceDebugState(state: DebugScreenState, action: DebugAction): DebugScreenState {
  switch (action.type) {
    case 'identity-page':
      return { ...state, identityPage: Math.max(0, Math.trunc(action.index)) };
    case 'identity-list':
      return { ...state, identityPage: 0, identityLocal: action.local };
    case 'identity-context':
      return { ...state, identityContext: action.value };
    case 'set-section':
      return {
        ...state,
        section: action.section,
        showFps:
          action.section === 'stress' ||
          action.section === 'live-sphere' ||
          action.section === 'turning'
            ? true
            : state.showFps,
      };
    case 'set-svg-world':
      return {
        ...state,
        svgWorld: action.world,
      };
    case 'toggle-svg-glow':
      return {
        ...state,
        svgGlowEnabled: !state.svgGlowEnabled,
      };
    case 'set-svg-weather-moving':
      return {
        ...state,
        svgWeatherMoving: action.moving,
        showFps: action.moving ? true : state.showFps,
      };
    case 'set-svg-weather-speed':
      return {
        ...state,
        svgWeatherSpeed: action.speed,
      };
    case 'set-svg-weather-rate':
      return {
        ...state,
        svgWeatherRates: {
          ...state.svgWeatherRates,
          [action.size]: Math.max(0.25, action.rateHz),
        },
      };
    case 'step-svg-seed-page':
      return {
        ...state,
        svgSeedPageStart: Math.max(1, state.svgSeedPageStart + Math.trunc(action.delta)),
      };
    case 'set-svg-load-mode':
      return {
        ...state,
        svgLoadMode: action.mode,
      };
    case 'toggle-turning-playing':
      return {
        ...state,
        turningPlaying: !state.turningPlaying,
        showFps: !state.turningPlaying ? true : state.showFps,
      };
    case 'set-turning-period':
      return {
        ...state,
        turningPeriodSec: action.periodSec,
      };
    case 'set-turning-pipeline-depth':
      return {
        ...state,
        turningPipelineDepth: action.depth,
      };
    case 'toggle-turning-load-playing':
      return {
        ...state,
        turningLoadPlaying: !state.turningLoadPlaying,
        showFps: !state.turningLoadPlaying ? true : state.showFps,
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
      };
    case 'set-model-size':
      return {
        ...state,
        spec: { ...state.spec, modelSize: action.modelSize },
      };
    case 'set-token-rate':
      return {
        ...state,
        spec: { ...state.spec, tokenRate: action.tokenRate },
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
    case 'set-live-count':
      return {
        ...state,
        liveSphereCount: action.count,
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
