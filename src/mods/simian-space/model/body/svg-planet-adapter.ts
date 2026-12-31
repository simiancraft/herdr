/**
 * Single contact point between the Debug screen and `model/planet/render.ts`.
 * When planet definitions, worlds, glow, or motion options change in `model/planet/`,
 * only this adapter needs updating.
 */

import { renderPlanet } from '../planet/render.ts';
import { nowPerfMs } from './spec.ts';

export type SvgPlanetSizePx = 256 | 96 | 32;

export const SVG_PLANET_SIZES: readonly SvgPlanetSizePx[] = [256, 96, 32];
export const SVG_LOAD_TEST_SIZE_PX: SvgPlanetSizePx = 32;

export interface SvgPlanetDefinition {
  readonly key: string;
  readonly label: string;
  readonly profile: 'pelagos-v1';
}

export interface GeneratedSvgPlanetOutput {
  readonly svg: string;
  readonly generateMs: number;
  readonly bytes: number;
}

export interface SvgPlanetAssetEntry {
  readonly key: string;
  readonly label: string;
  readonly size: SvgPlanetSizePx;
  readonly path: string;
  readonly generateMs: number;
  readonly bytes: number;
  readonly written: boolean;
}

export interface SvgPlanetLoadTestResult {
  readonly size: SvgPlanetSizePx;
  readonly entries: readonly SvgPlanetAssetEntry[];
  readonly fileCount: number;
  readonly totalBytes: number;
  readonly totalGenerateMs: number;
}

export const DEFAULT_SVG_PLANET_DEF: SvgPlanetDefinition = {
  key: 'pelagos-v1',
  label: 'Pelagos',
  profile: 'pelagos-v1',
};

/** Builds an ordered list of planet definitions for the SVG load test row. */
export function buildSvgLoadTestDefinitions(count: number): readonly SvgPlanetDefinition[] {
  const safeCount = Math.max(0, Math.trunc(count));
  const defs: SvgPlanetDefinition[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    defs.push(DEFAULT_SVG_PLANET_DEF);
  }
  return defs;
}

/** Generates a host-corrected SVG planet string and measures script generation time and UTF-8 bytes. */
export function generateHostPlanetSvg(
  def: SvgPlanetDefinition,
  pixelSize: SvgPlanetSizePx,
): GeneratedSvgPlanetOutput {
  const t0 = nowPerfMs();
  const svg = renderPlanet({
    profile: def.profile,
    renderer: 'host',
    pixelSize,
  });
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
