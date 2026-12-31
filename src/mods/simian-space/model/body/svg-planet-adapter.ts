/**
 * Single contact point between the Debug screen and `model/planet/`.
 * Owns preset worlds, host-corrected planet and glow generation, bounded weather time
 * calculation, and load-test definition rotation so future generator option changes
 * require editing only this module.
 */

import type { PlanetDefinition, RGB, SeedRole } from '../planet/definition.ts';
import { renderPlanetGlow } from '../planet/glow.ts';
import { planetPresets } from '../planet/presets.ts';
import { renderPlanet } from '../planet/render.ts';
import { nowPerfMs } from './spec.ts';

export type { PlanetDefinition, RGB, SeedRole };

export type SvgPlanetSizePx = 256 | 96 | 32;
export type SvgPlanetWorldId = 'ocean' | 'arid' | 'ice' | 'vesper';
export type SvgWeatherSpeed = 1 | 4 | 16 | 64;
export type SvgLoadTestMode = 'presets' | 'distinct';

export const SVG_PLANET_SIZES: readonly SvgPlanetSizePx[] = [256, 96, 32];
export const SVG_LOAD_TEST_SIZE_PX: SvgPlanetSizePx = 32;
export const SVG_WEATHER_SPEED_OPTIONS: readonly SvgWeatherSpeed[] = [1, 4, 16, 64];
export const SVG_SEEDED_PAGE_SIZE = 12;
export const SVG_SEEDED_TILE_SIZE_PX: SvgPlanetSizePx = 96;
const SVG_WEATHER_DURATION_SEC = 60;
const SVG_VIEWBOX_SIZE = 896;
const SVG_STUDY_UNITS_PER_SEC = 1.5;

export const SVG_WEATHER_RATE_OPTIONS: Readonly<Record<SvgPlanetSizePx, readonly number[]>> = {
  256: [0.5, 1, 2],
  96: [2, 4, 6, 8],
  32: [4, 6, 8, 10],
};

export const DEFAULT_SVG_WEATHER_RATES: Readonly<Record<SvgPlanetSizePx, number>> = {
  256: 1,
  96: 6,
  32: 8,
};

export interface SvgPlanetDefinition {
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

interface SvgPlanetSizeTelemetry {
  readonly requestedHz: number;
  readonly achievedHz: number;
  readonly rasterWaitMs: number;
}

export interface SvgMotionKinematics {
  readonly pxPerSec: number;
  readonly pxPerStep: number;
}

export interface SvgWeatherTelemetry {
  readonly genMs: number;
  readonly writeMs: number;
  readonly filesOnDisk: number;
  readonly weatherTimeSec: number;
  readonly perSize: Readonly<Record<SvgPlanetSizePx, SvgPlanetSizeTelemetry>>;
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

/** Maps monotonically increasing elapsed seconds onto a 0..60 s ping-pong weather study. */
export function pingPongWeatherTime(elapsedSec: number): number {
  if (!Number.isFinite(elapsedSec) || elapsedSec <= 0) return 0;
  const cycle = SVG_WEATHER_DURATION_SEC * 2;
  const pos = elapsedSec % cycle;
  return pos <= SVG_WEATHER_DURATION_SEC ? pos : cycle - pos;
}

/**
 * Computes honest screen-pixel motion speed and per-step jump size from the generator's
 * 1.5 viewBox-units/s study rate in an 896-unit viewBox.
 */
export function computeSvgMotionKinematics(
  pixelSize: SvgPlanetSizePx,
  speed: SvgWeatherSpeed,
  stepRateHz: number,
): SvgMotionKinematics {
  const pxPerSec = (SVG_STUDY_UNITS_PER_SEC * speed * pixelSize) / SVG_VIEWBOX_SIZE;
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
