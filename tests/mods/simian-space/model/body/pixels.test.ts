import { describe, expect, test } from 'bun:test';
import {
  generatePixelBodyPngs,
  renderRingsRgba,
  renderSphereCloudsRgba,
  renderSphereSurfaceRgba,
} from '../../../../../src/mods/simian-space/model/body/pixels.ts';
import { encodeRgbaPng } from '../../../../../src/mods/simian-space/model/body/png.ts';
import {
  GENERATED_BIOMES,
  RING_WIDTH_FRAC,
  SPHERE_RADIUS_FRAC,
} from '../../../../../src/mods/simian-space/model/body/spec.ts';

function lumaAt(rgba: Uint8Array, size: number, x: number, y: number): number {
  const idx = (y * size + x) * 4;
  return (rgba[idx] ?? 0) * 0.299 + (rgba[idx + 1] ?? 0) * 0.587 + (rgba[idx + 2] ?? 0) * 0.114;
}

describe('computed-pixel PNG encoder and ray-sphere shader', () => {
  test('encodeRgbaPng writes valid PNG headers and rejects mismatched buffer sizes', () => {
    const rgba = new Uint8Array(4 * 4 * 4).fill(180);
    const png = encodeRgbaPng(4, 4, rgba);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    expect(view.getUint32(16, false)).toBe(4);
    expect(view.getUint32(20, false)).toBe(4);
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(6);
    expect(() => encodeRgbaPng(4, 4, new Uint8Array(12))).toThrow();
  });

  test('every biome lights the upper-left limb brighter than the lower-right night side', () => {
    const size = 32;
    for (const biome of GENERATED_BIOMES) {
      const rgba = renderSphereSurfaceRgba({ seed: 42, biome }, size);
      expect(rgba[3]).toBe(0);
      expect(rgba[(16 * size + 16) * 4 + 3]).toBe(255);
      expect(lumaAt(rgba, size, 12, 12)).toBeGreaterThan(lumaAt(rgba, size, 21, 21));
    }
  });

  test('cloud buffers separate broken cumulus from full-coverage overcast', () => {
    const size = 64;
    const { cumulus, overcast } = renderSphereCloudsRgba(42, size);
    let cumGaps = 0;
    let cumSolid = 0;
    let overSolid = 0;
    const limit = size * SPHERE_RADIUS_FRAC * 0.7;
    const half = size * 0.5;

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (Math.hypot(x + 0.5 - half, y + 0.5 - half) > limit) continue;
        const aCum = cumulus[(y * size + x) * 4 + 3] ?? 0;
        const aOver = overcast[(y * size + x) * 4 + 3] ?? 0;
        if (aCum === 0) cumGaps += 1;
        if (aCum > 160) cumSolid += 1;
        if (aOver >= 245) overSolid += 1;
      }
    }
    expect(cumGaps).toBeGreaterThan(50);
    expect(cumSolid).toBeGreaterThan(50);
    expect(overSolid).toBeGreaterThan(400);
  });

  test('rings split into non-empty back and front buffers and pack into PNGs', () => {
    const rings = renderRingsRgba({ seed: 42, biome: 'gas' }, 64);
    expect(rings.width).toBe(Math.round(64 * RING_WIDTH_FRAC));
    expect(rings.height).toBe(64);
    expect(rings.back.filter((v, idx) => idx % 4 === 3 && v > 0).length).toBeGreaterThan(50);
    expect(rings.front.filter((v, idx) => idx % 4 === 3 && v > 0).length).toBeGreaterThan(50);

    const packed = generatePixelBodyPngs({ seed: 42, biome: 'gas', rings: true }, 32);
    expect(packed.ringBackPng).not.toBeNull();
    expect(packed.ringFrontPng).not.toBeNull();
    expect(packed.surfacePng.length).toBeGreaterThan(100);
  });
});
