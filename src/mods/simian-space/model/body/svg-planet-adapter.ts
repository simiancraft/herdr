/**
 * Single contact point between the Debug screen and `model/planet/`.
 * Owns preset worlds, host-corrected planet and glow generation, bounded weather time
 * calculation, and load-test definition rotation so future generator option changes
 * require editing only this module.
 */

import { createPlanetBake, PLANET_BAKE_VERSION } from '../planet/bake.ts';
import { createPlanetSphereBake } from '../planet/bake-sphere.ts';
import { framePlanet } from '../planet/baked-frame.ts';
import type { PlanetDefinition, RGB, SeedRole } from '../planet/definition.ts';
import { renderPlanetGlow } from '../planet/glow.ts';
import { planetPresets } from '../planet/presets.ts';
import { renderPlanet } from '../planet/render.ts';
import { nowPerfMs } from './spec.ts';

export type { PlanetDefinition, RGB, SeedRole };

export type SvgPlanetSizePx = 256 | 96 | 32;
export type SvgPlanetWorldId = 'ocean' | 'arid' | 'ice' | 'vesper';
export type SvgWeatherSpeed = 1 | 2 | 4 | 8;
export type SvgLoadTestMode = 'presets' | 'distinct';
export type TurningPeriodSec = 60 | 20 | 6;
export type TurningPipelineDepth = 1 | 2 | 3;

export const SVG_PLANET_SIZES: readonly SvgPlanetSizePx[] = [256, 96, 32];
export const SVG_LOAD_TEST_SIZE_PX: SvgPlanetSizePx = 32;
export const SVG_WEATHER_SPEED_OPTIONS: readonly SvgWeatherSpeed[] = [1, 2, 4, 8];
export const SVG_SEEDED_PAGE_SIZE = 12;
export const SVG_SEEDED_TILE_SIZE_PX: SvgPlanetSizePx = 96;
export const TURNING_PERIOD_OPTIONS: readonly TurningPeriodSec[] = [60, 20, 6];
export const DEFAULT_TURNING_PERIOD_SEC: TurningPeriodSec = 20;
export const TURNING_PIPELINE_DEPTHS: readonly TurningPipelineDepth[] = [1, 2, 3];
export const DEFAULT_TURNING_PIPELINE_DEPTH: TurningPipelineDepth = 3;
export const BAKED_TEXTURE_WIDTH = 256;
const BAKED_HASH_VERSION = PLANET_BAKE_VERSION.replace(/[^a-zA-Z0-9._-]+/g, '_');
const SVG_WEATHER_DURATION_SEC = 60;
const SVG_VIEWBOX_SIZE = 896;
export const SVG_TURN_SECONDS = 60;

export const SVG_WEATHER_RATE_OPTIONS: Readonly<Record<SvgPlanetSizePx, readonly number[]>> = {
  256: [6, 12, 24],
  96: [6, 12, 24],
  32: [6, 12, 24],
};

export const DEFAULT_SVG_WEATHER_RATES: Readonly<Record<SvgPlanetSizePx, number>> = {
  256: 24,
  96: 24,
  32: 24,
};

export interface SvgPlanetDefinition {
  readonly bakeWidth?: number;
  readonly world: SvgPlanetWorldId;
  readonly key: string;
  readonly label: string;
  readonly seed?: number;
  /** Optional custom `PlanetDefinition` (e.g. from `worldFor(seed)`); falls back to `planetPresets[world]`. */
  readonly planet?: PlanetDefinition;
}

export const SVG_PLANET_WORLDS: readonly SvgPlanetDefinition[] = [
  { world: 'ocean', key: 'ocean', label: planetPresets.ocean.name },
  { world: 'arid', key: 'arid', label: planetPresets.arid.name },
  { world: 'ice', key: 'ice', label: planetPresets.ice.name },
  { world: 'vesper', key: 'vesper', label: planetPresets.vesper.name },
];

export const DEFAULT_SVG_PLANET_WORLD: SvgPlanetWorldId = 'ocean';

export interface GeneratedSvgPlanetOutput {
  readonly svg: string;
  readonly generateMs: number;
  readonly bytes: number;
}

export interface SvgPlanetAssetEntry {
  readonly key: string;
  readonly label: string;
  readonly seed?: number;
  readonly size: SvgPlanetSizePx;
  readonly path: string;
  readonly glowPath: string;
  readonly generateMs: number;
  readonly bytes: number;
  readonly glowBytes: number;
  readonly written: boolean;
}

export interface SvgMotionKinematics {
  readonly pxPerSec: number;
  readonly pxPerStep: number;
}

export interface SvgWeatherTelemetry {
  readonly genMs: number;
  readonly writeMs: number;
  readonly filesOnDisk: number;
  readonly phase: number;
  readonly progress: number;
  readonly perSize: TurningTelemetry['perSize'];
}

export interface SvgPlanetLoadTestResult {
  readonly mode: SvgLoadTestMode;
  readonly size: SvgPlanetSizePx;
  readonly entries: readonly SvgPlanetAssetEntry[];
  readonly fileCount: number;
  readonly totalBytes: number;
  readonly totalGenerateMs: number;
  readonly totalWriteMs: number;
  readonly writtenCount: number;
}

export interface SvgSeededPageResult {
  readonly startSeed: number;
  readonly entries: readonly SvgPlanetAssetEntry[];
  readonly totalGenerateMs: number;
  readonly totalBytes: number;
}

export interface BakedTexturePaths {
  readonly surface: string;
  readonly water: string;
  readonly clouds: string;
  readonly highClouds?: string;
}

export interface BakedSpherePaths {
  readonly map: string;
  readonly light: string;
  readonly air: string;
  readonly glint: string;
}

export type BakedPlanetFramePaths = BakedTexturePaths & BakedSpherePaths;

export interface PlanetTextureBakeResult {
  readonly width: number;
  readonly height: number;
  readonly surface: Uint8Array;
  readonly water: Uint8Array;
  readonly clouds: Uint8Array;
  readonly highClouds?: Uint8Array;
}

export interface PlanetTextureBakeHandle {
  step(budgetMs: number): { readonly done: boolean; readonly progress: number };
  result(): PlanetTextureBakeResult;
}

export interface BakedSphereResult {
  readonly size: number;
  readonly map: Uint8Array;
  readonly light: Uint8Array;
  readonly air: Uint8Array;
  readonly glint: Uint8Array;
}

export interface PlanetSphereBakeHandle {
  step(budgetMs: number): { readonly done: boolean; readonly progress: number };
  result(): BakedSphereResult;
}

interface TurningSizeTelemetry {
  readonly loadedHz: number;
  readonly displayedHz: number;
  readonly rasterWaitMs: number;
  readonly sphereMs: number;
  readonly sphereCached: boolean;
}

export interface TurningTelemetry {
  readonly bakeWallMs: number;
  readonly bakeLongestSliceMs: number;
  readonly bakeCached: boolean;
  readonly bakeProgress: number;
  readonly baking: boolean;
  readonly frameScriptMs: number;
  readonly frameWriteMs?: number;
  readonly filesOnDisk: number;
  readonly phase: number;
  readonly perSize: Readonly<Record<SvgPlanetSizePx, TurningSizeTelemetry>>;
}

export interface TurningLoadTelemetry {
  readonly active: boolean;
  readonly bakingWorldIndex: number;
  readonly bakingWorldLabel: string;
  readonly totalWorlds: number;
  readonly bakeProgress: number;
  readonly bakeWallMs: number;
  readonly bakeLongestSliceMs: number;
  readonly sphereMs: number;
  readonly scriptMs: number;
  readonly loadedHz: number;
  readonly displayedHz: number;
  readonly rasterWaitMs: number;
  readonly filesOnDisk: number;
}

/** Returns the raw `PlanetDefinition` preset for one of the four named world families. */
export function getPresetPlanetDefinition(world: SvgPlanetWorldId): PlanetDefinition {
  return planetPresets[world];
}

/** Returns the definition metadata for a named preset world. */
export function getSvgPlanetDefinition(world: SvgPlanetWorldId): SvgPlanetDefinition {
  for (const def of SVG_PLANET_WORLDS) {
    if (def.world === world) return def;
  }
  return SVG_PLANET_WORLDS[0] as SvgPlanetDefinition;
}

/** Builds an ordered list of definitions rotating through all four preset worlds. */
export function buildSvgLoadTestDefinitions(count: number): readonly SvgPlanetDefinition[] {
  const safeCount = Math.max(0, Math.trunc(count));
  const defs: SvgPlanetDefinition[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    const def = SVG_PLANET_WORLDS[i % SVG_PLANET_WORLDS.length];
    if (def !== undefined) defs.push(def);
  }
  return defs;
}

/** Peak projected surface speed at the centre of the equator. */
export function computeSvgMotionKinematics(
  pixelSize: SvgPlanetSizePx,
  speed: SvgWeatherSpeed,
  stepRateHz: number,
): SvgMotionKinematics {
  const radiusPx = (planetPresets.ocean.geometry.radius * pixelSize) / SVG_VIEWBOX_SIZE;
  const pxPerSec = (2 * Math.PI * radiusPx * speed) / SVG_TURN_SECONDS;
  const safeHz = Math.max(0.05, stepRateHz);
  return {
    pxPerSec,
    pxPerStep: pxPerSec / safeHz,
  };
}

/** Generates a host-corrected SVG planet string at `pixelSize` and optional weather `timeSec`. */
export function generateHostPlanetSvg(
  def: SvgPlanetDefinition,
  pixelSize: SvgPlanetSizePx,
  timeSec = 0,
): GeneratedSvgPlanetOutput {
  const definition = def.planet ?? planetPresets[def.world];
  const clampedTime = Math.max(0, Math.min(SVG_WEATHER_DURATION_SEC, timeSec));
  const t0 = nowPerfMs();
  const svg = renderPlanet({
    definition,
    renderer: 'host',
    pixelSize,
    ...(clampedTime > 0 ? { time: clampedTime } : {}),
  });
  const generateMs = nowPerfMs() - t0;
  return {
    svg,
    generateMs,
    bytes: utf8ByteLength(svg),
  };
}

/** Generates the separate static outer atmosphere glow SVG stacked behind the planet disc. */
export function generateHostPlanetGlowSvg(
  def: SvgPlanetDefinition,
  pixelSize: SvgPlanetSizePx,
): GeneratedSvgPlanetOutput {
  const definition = def.planet ?? planetPresets[def.world];
  const t0 = nowPerfMs();
  const svg = renderPlanetGlow(definition, pixelSize, 'host');
  const generateMs = nowPerfMs() - t0;
  return {
    svg,
    generateMs,
    bytes: utf8ByteLength(svg),
  };
}

/**
 * Returns a deterministic, versioned hash of a planet's full `PlanetDefinition`
 * (independent of preset name) so baked textures and sphere maps are safely keyed for
 * both preset worlds and `worldFor(seed)` worlds.
 */
export function hashPlanetDefinition(def: SvgPlanetDefinition): string {
  const d = def.planet ?? planetPresets[def.world];
  const canonical = JSON.stringify([
    BAKED_HASH_VERSION,
    def.bakeWidth ?? 256,
    d.geometry.radius,
    d.geology.seed,
    d.geology.seeds?.continents ?? null,
    d.geology.seeds?.rock ?? null,
    d.geology.seeds?.wind ?? null,
    d.geology.seeds?.vapor ?? null,
    d.geology.seeds?.pressure ?? null,
    d.geology.continentSize,
    d.geology.seaLevel,
    d.geology.ruggedness,
    d.geology.palette,
    d.atmosphere.color,
    d.atmosphere.strength,
    d.weather.cloudCover,
    d.weather.softness,
    d.lighting.direction,
  ]);
  const h1 = fnv1a32(canonical, 2166136261);
  const h2 = fnv1a32(canonical, 33554467);
  return `${BAKED_HASH_VERSION}-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/** Starts a cooperative sliced texture bake (`createPlanetBake`); never uses one-shot `bakePlanet`. */
export function startPlanetTextureBake(
  def: SvgPlanetDefinition,
  width: number = BAKED_TEXTURE_WIDTH,
): PlanetTextureBakeHandle {
  const definition = def.planet ?? planetPresets[def.world];
  return createPlanetBake(definition, width, nowPerfMs);
}

/** Context changes reuse terrain and only evaluate weather. */
export function startPlanetWeatherBake(
  def: SvgPlanetDefinition,
  width: number,
): PlanetTextureBakeHandle {
  return createPlanetBake(def.planet ?? planetPresets[def.world], width, nowPerfMs, {
    weatherOnly: true,
  });
}

export function surfaceDefinition(def: SvgPlanetDefinition): SvgPlanetDefinition {
  const d = def.planet ?? planetPresets[def.world];
  return { ...def, planet: { ...d, weather: { ...d.weather, cloudCover: 0 } } };
}

/** Starts a cooperative sliced sphere-map bake (`createPlanetSphereBake`); never blocks the UI thread. */
export function startPlanetSphereBake(
  def: SvgPlanetDefinition,
  size: SvgPlanetSizePx,
): PlanetSphereBakeHandle {
  const definition = def.planet ?? planetPresets[def.world];
  return createPlanetSphereBake(definition, size, nowPerfMs);
}

/** Generates a single host-adapted turning frame SVG for `phase` in `[0, 1)` from baked PNG paths. */
export function generateHostTurningFrameSvg(
  def: SvgPlanetDefinition,
  phase: number,
  size: SvgPlanetSizePx,
  paths: BakedPlanetFramePaths,
): GeneratedSvgPlanetOutput {
  const definition = def.planet ?? planetPresets[def.world];
  const wrapped = Number.isFinite(phase) ? ((phase % 1) + 1) % 1 : 0;
  const t0 = nowPerfMs();
  const svg = framePlanet(definition, wrapped, size, paths, 'host');
  const generateMs = nowPerfMs() - t0;
  return {
    svg,
    generateMs,
    bytes: utf8ByteLength(svg),
  };
}

function fnv1a32(text: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}
