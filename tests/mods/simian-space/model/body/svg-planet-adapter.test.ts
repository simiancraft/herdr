import { describe, expect, test } from 'bun:test';
import {
  buildSvgLoadTestDefinitions,
  computeSvgMotionKinematics,
  DEFAULT_SVG_WEATHER_RATES,
  generateHostPlanetGlowSvg,
  generateHostPlanetSvg,
  getSvgPlanetDefinition,
  pingPongWeatherTime,
  SVG_PLANET_SIZES,
  SVG_PLANET_WORLDS,
  SVG_WEATHER_SPEED_OPTIONS,
} from '../../../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';

describe('svg-planet-adapter (single contact point with model/planet/)', () => {
  test('exposes all four preset worlds and generates host-corrected planet and glow SVGs', () => {
    expect(SVG_PLANET_WORLDS.map((w) => w.label)).toEqual([
      'Pelagos',
      'Sirocco',
      'Nacre',
      'Vesper',
    ]);
    expect(DEFAULT_SVG_WEATHER_RATES).toEqual({ 256: 1, 96: 6, 32: 8 });

    const seenSvgs = new Set<string>();
    for (const def of SVG_PLANET_WORLDS) {
      const planet256 = generateHostPlanetSvg(def, 256, 0);
      expect(planet256.svg).toContain('width="128"');
      expect(planet256.svg).toContain('viewBox="0 0 896 896"');
      expect(planet256.bytes).toBeGreaterThan(2000);
      seenSvgs.add(planet256.svg);

      const glow256 = generateHostPlanetGlowSvg(def, 256);
      expect(glow256.svg).toContain('width="128"');
      expect(glow256.svg).toContain('radialGradient');
      expect(glow256.bytes).toBeGreaterThan(200);
    }
    expect(seenSvgs.size).toBe(4);

    for (const size of SVG_PLANET_SIZES) {
      const still = generateHostPlanetSvg(getSvgPlanetDefinition('ocean'), size, 0);
      const moving = generateHostPlanetSvg(getSvgPlanetDefinition('ocean'), size, 12.5);
      expect(still.svg).toContain(`width="${size / 2}"`);
      expect(moving.svg).toContain(`width="${size / 2}"`);
      expect(moving.svg).not.toBe(still.svg);
    }
  });

  test('pingPongWeatherTime maps elapsed seconds cleanly onto 0..60..0', () => {
    expect(pingPongWeatherTime(-5)).toBe(0);
    expect(pingPongWeatherTime(0)).toBe(0);
    expect(pingPongWeatherTime(15)).toBe(15);
    expect(pingPongWeatherTime(60)).toBe(60);
    expect(pingPongWeatherTime(75)).toBe(45);
    expect(pingPongWeatherTime(120)).toBe(0);
    expect(pingPongWeatherTime(135)).toBe(15);
  });

  test('computeSvgMotionKinematics converts 1.5 viewBox units/s into screen px/s and px/step', () => {
    expect(SVG_WEATHER_SPEED_OPTIONS).toEqual([1, 4, 16, 64]);
    const x1_256 = computeSvgMotionKinematics(256, 1, 1);
    expect(x1_256.pxPerSec).toBeCloseTo((1.5 * 256) / 896, 4);
    expect(x1_256.pxPerStep).toBeCloseTo(x1_256.pxPerSec, 4);

    const x64_256 = computeSvgMotionKinematics(256, 64, 1);
    expect(x64_256.pxPerSec).toBeCloseTo((1.5 * 64 * 256) / 896, 4);
    expect(x64_256.pxPerStep).toBeCloseTo(x64_256.pxPerSec, 4);

    const x64_96 = computeSvgMotionKinematics(96, 64, 6);
    expect(x64_96.pxPerSec).toBeCloseTo((1.5 * 64 * 96) / 896, 4);
    expect(x64_96.pxPerStep).toBeCloseTo(x64_96.pxPerSec / 6, 4);
  });

  test('buildSvgLoadTestDefinitions rotates across all four preset worlds', () => {
    expect(buildSvgLoadTestDefinitions(1).map((d) => d.world)).toEqual(['ocean']);
    const list20 = buildSvgLoadTestDefinitions(20);
    expect(list20).toHaveLength(20);
    expect(new Set(list20.map((d) => d.world)).size).toBe(4);
    const list200 = buildSvgLoadTestDefinitions(200);
    expect(list200).toHaveLength(200);
    expect(new Set(list200.map((d) => d.world)).size).toBe(4);
  });
});
