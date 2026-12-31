/**
 * Pure unit tests for the live textured-sphere renderer:
 * equirectangular diffuse map generation, LUT caching and reuse, zero-copy PAM (`P7`) encoding,
 * rotation via integer longitude offset under fixed view-space lighting, and live map edits.
 */

import { describe, expect, test } from 'bun:test';
import {
  buildSurfaceDiffuseMap,
  buildSurfaceDiffuseMapAsync,
  createLiveSurfaceLayer,
  createPamFrameBuffer,
  encodePamRgba,
  getSphereGeometryLut,
  getSphereShadingLut,
  liveMapDimensions,
  renderLiveSphereSurfaceFrame,
  renderStaticGlowOverlayRgba,
  stampDecalOnDiffuseMap,
} from '../../../../../src/mods/simian-space/model/body/live-sphere.ts';
import { GENERATED_BIOME_PALETTES } from '../../../../../src/mods/simian-space/model/body/palettes.ts';
import { GENERATED_BIOMES } from '../../../../../src/mods/simian-space/model/body/spec.ts';

describe('live textured sphere model and LUT renderer', () => {
  test('generates seamless equirectangular diffuse maps matching sync and async across biomes', async () => {
    expect(liveMapDimensions('128x64')).toEqual({ width: 128, height: 64 });
    expect(liveMapDimensions('256x128')).toEqual({ width: 256, height: 128 });
    expect(liveMapDimensions('512x256')).toEqual({ width: 512, height: 256 });

    const syncMap = buildSurfaceDiffuseMap({ seed: 42, biome: 'verdant' }, '128x64');
    const asyncMap = await buildSurfaceDiffuseMapAsync(
      { seed: 42, biome: 'verdant' },
      '128x64',
      () => Promise.resolve(),
    );
    expect(Buffer.compare(Buffer.from(syncMap.rgba), Buffer.from(asyncMap.rgba))).toBe(0);
    expect(syncMap.rgba.length).toBe(128 * 64 * 4);
    expect(syncMap.version).toBe(1);

    // Every texel in a surface diffuse map is opaque for crisp flat-map display.
    for (let i = 3; i < syncMap.rgba.length; i += 4) {
      expect(syncMap.rgba[i]).toBe(255);
    }

    // Longitude seam continuity: left edge (tx=0) and right edge (tx=width-1) stay close on the equator.
    const eqRow = Math.floor(syncMap.height / 2) * syncMap.width;
    const leftIdx = eqRow * 4;
    const rightIdx = (eqRow + syncMap.width - 1) * 4;
    const seamDiff =
      Math.abs((syncMap.rgba[leftIdx] ?? 0) - (syncMap.rgba[rightIdx] ?? 0)) +
      Math.abs((syncMap.rgba[leftIdx + 1] ?? 0) - (syncMap.rgba[rightIdx + 1] ?? 0)) +
      Math.abs((syncMap.rgba[leftIdx + 2] ?? 0) - (syncMap.rgba[rightIdx + 2] ?? 0));
    expect(seamDiff).toBeLessThan(90);

    for (const biome of GENERATED_BIOMES) {
      const m = buildSurfaceDiffuseMap({ seed: 7, biome }, '128x64');
      expect(m.rgba.length).toBe(128 * 64 * 4);
    }
  });

  test('shares cached geometry and shading LUTs by size and encodes zero-copy PAM P7 RGBA buffers', () => {
    const g1 = getSphereGeometryLut(96);
    const g2 = getSphereGeometryLut(96);
    expect(g1).toBe(g2);

    const s1 = getSphereShadingLut(96);
    const s2 = getSphereShadingLut(96);
    expect(s1).toBe(s2);
    expect(g1.pixelCount).toBe(s1.pixelCount);
    expect(g1.pixelCount).toBeGreaterThan(3000);
    expect(g1.pixelCount).toBeLessThan(96 * 96);

    const buf = createPamFrameBuffer(32, 32);
    const header = Buffer.from(buf.bytes.subarray(0, buf.headerLen)).toString('ascii');
    expect(header).toContain(
      'P7\nWIDTH 32\nHEIGHT 32\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n',
    );
    expect(buf.pixels.byteOffset).toBe(buf.headerLen);
    expect(buf.bytes.length).toBe(buf.headerLen + 32 * 32 * 4);

    const flatPam = encodePamRgba(4, 2, new Uint8Array(4 * 2 * 4).fill(200));
    expect(flatPam[0]).toBe(0x50); // 'P'
    expect(flatPam[1]).toBe(0x37); // '7'
  });

  test('turns the textured sphere with strictly binary alpha (zero translucent strobe) and renders static glow overlay separately', () => {
    const size = 96 as const;
    const map = buildSurfaceDiffuseMap({ seed: 42, biome: 'verdant' }, '128x64');
    const bufA = createPamFrameBuffer(size, size);
    const bufB = createPamFrameBuffer(size, size);

    const statsA = renderLiveSphereSurfaceFrame(
      createLiveSurfaceLayer(map, 'verdant', 0),
      size,
      bufA,
      undefined,
      undefined,
      () => 10,
    );
    const statsB = renderLiveSphereSurfaceFrame(
      createLiveSurfaceLayer(map, 'verdant', 1.4),
      size,
      bufB,
      undefined,
      undefined,
      () => 10,
    );
    expect(statsA.activePixels).toBeGreaterThan(3000);
    expect(statsB.byteLength).toBe(bufB.bytes.length);
    // Rotating changes pixels on the sphere surface.
    expect(Buffer.compare(Buffer.from(bufA.pixels), Buffer.from(bufB.pixels))).not.toBe(0);

    // Every pixel in the per-frame buffer is strictly binary alpha (0 or 255): zero translucent halo/edge strobe.
    for (let i = 3; i < bufA.pixels.length; i += 4) {
      const a = bufA.pixels[i] ?? 0;
      expect(a === 0 || a === 255).toBe(true);
    }

    // Static glow overlay carries the atmospheric rim + outer halo while keeping the interior transparent.
    const glow = renderStaticGlowOverlayRgba(size, GENERATED_BIOME_PALETTES.verdant.rim);
    expect(glow[3]).toBe(0); // outer corner transparent
    const centerIdx = (48 * size + 48) * 4;
    expect(glow[centerIdx + 3]).toBe(0); // sphere interior transparent
    let haloPixels = 0;
    for (let i = 3; i < glow.length; i += 4) {
      if ((glow[i] ?? 0) > 0) haloPixels += 1;
    }
    expect(haloPixels).toBeGreaterThan(200);

    // Fixed upper-left key light: upper-left quadrant is brighter than lower-right night side.
    const litIdx = (34 * size + 34) * 4;
    const darkIdx = (62 * size + 62) * 4;
    const litLuma =
      (bufA.pixels[litIdx] ?? 0) + (bufA.pixels[litIdx + 1] ?? 0) + (bufA.pixels[litIdx + 2] ?? 0);
    const darkLuma =
      (bufA.pixels[darkIdx] ?? 0) +
      (bufA.pixels[darkIdx + 1] ?? 0) +
      (bufA.pixels[darkIdx + 2] ?? 0);
    expect(litLuma).toBeGreaterThan(darkLuma);

    // Corners outside the atmospheric halo stay transparent.
    expect(bufA.pixels[3]).toBe(0);

    // Editing the diffuse map in place increments version and immediately changes the next frame.
    const beforeEdit = Buffer.from(bufA.pixels);
    stampDecalOnDiffuseMap(map, 0, 0, 0.35);
    expect(map.version).toBe(2);
    renderLiveSphereSurfaceFrame(createLiveSurfaceLayer(map, 'verdant', 0), size, bufA);
    expect(Buffer.compare(beforeEdit, Buffer.from(bufA.pixels))).not.toBe(0);
  });
});
