import { describe, expect, test } from 'bun:test';
import {
  fbm3,
  noise3,
  ridged3,
  smoothstep,
} from '../../../../../src/mods/simian-space/model/body/noise.ts';
import { GENERATED_BIOME_PALETTES } from '../../../../../src/mods/simian-space/model/body/palettes.ts';
import {
  BODY_PNG_ENCODER_VERSION,
  clampUnit,
  cloudCacheKey,
  cloudOpacities,
  DEFAULT_GENERATED_BODY_SPEC,
  effectiveDiameterPx,
  formatContextShare,
  formatDegrees,
  formatFixedReadout,
  formatFps,
  formatKb,
  formatModelSize,
  formatMs,
  formatTokenRate,
  GENERATED_BIOMES,
  GENERATED_BODY_SIZES,
  GENERATED_MODEL_SIZES,
  GENERATED_MOON_PROFILES,
  modelSizeScale,
  orbitalPeriodMs,
  surfaceCacheKey,
} from '../../../../../src/mods/simian-space/model/body/spec.ts';

describe('generated body spec and noise', () => {
  test('modelSizeScale increases from small to frontier and uses a neutral baseline for null', () => {
    const s = modelSizeScale('small');
    const m = modelSizeScale('medium');
    const l = modelSizeScale('large');
    const f = modelSizeScale('frontier');
    expect(s).toBeLessThan(m);
    expect(m).toBeLessThan(l);
    expect(l).toBeLessThan(f);
    expect(modelSizeScale(null)).toBe(m);
    expect(GENERATED_MODEL_SIZES).toContain(null);
  });

  test('effectiveDiameterPx scales moons smaller than planets from the same spec', () => {
    const planetPx = effectiveDiameterPx({ size: 96, modelSize: 'large', role: 'planet' });
    const moonPx = effectiveDiameterPx({ size: 96, modelSize: 'large', role: 'moon' });
    expect(moonPx).toBeLessThan(planetPx);
    expect(
      effectiveDiameterPx({ size: 16, modelSize: 'small', role: 'moon' }),
    ).toBeGreaterThanOrEqual(8);
  });

  test('orbitalPeriodMs returns null for idle and not-reported, and speeds up with tokenRate', () => {
    expect(orbitalPeriodMs(null)).toBeNull();
    expect(orbitalPeriodMs(0)).toBeNull();
    expect(orbitalPeriodMs(-5)).toBeNull();

    const slow = orbitalPeriodMs(20);
    const mid = orbitalPeriodMs(80);
    const fast = orbitalPeriodMs(220);
    expect(slow ?? 0).toBeGreaterThan(mid ?? 0);
    expect(mid ?? 0).toBeGreaterThan(fast ?? 0);
    expect(fast ?? 0).toBeGreaterThanOrEqual(900);
  });

  test('cloudOpacities keeps 0 clear, 1 fully covered, and null flagged as notReported', () => {
    expect(cloudOpacities(0)).toEqual({
      cumulusOpacity: 0,
      overcastOpacity: 0,
      notReported: false,
    });
    expect(cloudOpacities(1)).toEqual({
      cumulusOpacity: 1,
      overcastOpacity: 1,
      notReported: false,
    });
    expect(cloudOpacities(null)).toEqual({
      cumulusOpacity: 0,
      overcastOpacity: 0,
      notReported: true,
    });
    expect(cloudOpacities(0.45).cumulusOpacity).toBeGreaterThan(0.5);
  });

  test('cache keys are deterministic, include encoder version, and exclude contextShare and tokenRate', () => {
    expect(BODY_PNG_ENCODER_VERSION).toBe('v2');
    expect(surfaceCacheKey({ seed: 42, biome: 'verdant', rings: true }, 256)).toBe(
      `verdant_s42_256_r1_${BODY_PNG_ENCODER_VERSION}`,
    );
    expect(surfaceCacheKey({ seed: 42, biome: 'verdant', rings: false }, 256)).toBe(
      `verdant_s42_256_r0_${BODY_PNG_ENCODER_VERSION}`,
    );
    expect(cloudCacheKey(42, 256)).toBe(`clouds_s42_256_${BODY_PNG_ENCODER_VERSION}`);
  });

  test('formatters emit explicit literal labels for reported and not-reported values', () => {
    expect(formatModelSize(null)).toBe('Not reported');
    expect(formatModelSize('large')).toBe('Large (200B)');
    expect(formatContextShare(null)).toBe('Not reported');
    expect(formatContextShare(0.45)).toBe('45%');
    expect(formatTokenRate(null)).toBe('Not reported');
    expect(formatTokenRate(0)).toBe('Idle (0 tok/s)');
    expect(formatTokenRate(80)).toBe('80 tok/s');
    expect(formatFixedReadout(0.4, 1, 5, 'ms')).toBe('  0.4 ms');
    expect(formatFixedReadout(12.34, 1, 5, 'ms')).toBe(' 12.3 ms');
    expect(formatMs(0.424)).toBe('  0.4 ms');
    expect(formatMs(9.994)).toBe(' 10.0 ms');
    expect(formatMs(10)).toBe(' 10.0 ms');
    expect(formatMs(42.36)).toBe(' 42.4 ms');
    expect(formatMs(0.4).length).toBe(formatMs(99.9).length);
    expect(formatKb(0)).toBe('   0.0 KB');
    expect(formatKb(1536)).toBe('   1.5 KB');
    expect(formatKb(262_144)).toBe(' 256.0 KB');
    expect(formatKb(0).length).toBe(formatKb(512_000).length);
    expect(formatFps(0)).toBe(' 0.0');
    expect(formatFps(29.8)).toBe('29.8');
    expect(formatDegrees(0)).toBe('  0°');
    expect(formatDegrees(92)).toBe(' 92°');
    expect(formatDegrees(359)).toBe('359°');
    expect(clampUnit(2, 0, 1)).toBe(1);
    expect(clampUnit(-1, 0, 1)).toBe(0);
  });

  test('palettes, sizes, and moon profiles cover all five biomes and missing-data states', () => {
    expect(GENERATED_BODY_SIZES).toEqual([16, 32, 96, 256]);
    for (const biome of GENERATED_BIOMES) {
      expect(GENERATED_BIOME_PALETTES[biome].label.length).toBeGreaterThan(0);
    }
    expect(DEFAULT_GENERATED_BODY_SPEC.size).toBe(256);
    expect(GENERATED_MOON_PROFILES.length).toBe(6);
    expect(GENERATED_MOON_PROFILES.some((m) => m.contextShare === null)).toBe(true);
    expect(GENERATED_MOON_PROFILES.some((m) => m.modelSize === null)).toBe(true);
  });

  test('3D noise helpers stay within [0, 1], are deterministic, and vary by seed', () => {
    const a = noise3(0.4, -0.2, 0.7, 42);
    const b = noise3(0.4, -0.2, 0.7, 42);
    const c = noise3(0.4, -0.2, 0.7, 137);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(1);

    const f = fbm3(1.2, 0.5, -0.8, 42, 4);
    const r = ridged3(1.2, 0.5, -0.8, 42, 3);
    expect(f).toBeGreaterThanOrEqual(0);
    expect(f).toBeLessThanOrEqual(1);
    expect(r).toBeGreaterThanOrEqual(0);
    expect(r).toBeLessThanOrEqual(1);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
  });
});
