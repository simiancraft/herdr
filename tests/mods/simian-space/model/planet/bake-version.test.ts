import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { encodeRgbaPng } from '../../../../../src/mods/simian-space/model/body/png.ts';
import {
  bakePlanet,
  PLANET_BAKE_VERSION,
} from '../../../../../src/mods/simian-space/model/planet/bake.ts';
import { bakePlanetSphere } from '../../../../../src/mods/simian-space/model/planet/bake-sphere.ts';
import type {
  PlanetDefinition,
  RGB,
} from '../../../../../src/mods/simian-space/model/planet/definition.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';

// Keep old pixel fixtures. New pixels require a new version and a new digest entry.
// periodic-1 migrated from compressed bytes without changing its pixel contract.
const fixtures: Readonly<Record<string, string>> = {
  'light-1': 'ed2ffc3b6038517275f13ab9d74386a0dbd2571032975b70d260def01038ac9f',
  'relief-2': 'ea4a156a91a2055dce3e3cf492fd779fc2d3b3a5001e92c5cdb7bbf910082cb6',
  'relief-1': 'ea4a156a91a2055dce3e3cf492fd779fc2d3b3a5001e92c5cdb7bbf910082cb6',
  'border-1': '8f930169d7a4ee1964a2da62e8c8059adcd92a22b9a0ffce2f5eef490c260005',
  'weather-1': 'b61088404d71aab6ace5859e20074444962e1f8dabafef37380af43bbd9ce781',
  'periodic-2': 'b82624ce99b635ea064f60a7177c5fb60f2948fa2f0db3f331a3fa06b05a0e8c',
  'periodic-1': 'bfe40e065ef110e74f6365a690080ce7fb094aaa478540e9049a0a6a1f241ba1',
};
test('disk bake version pins decoded texture and sphere pixels across all four presets', () => {
  const expected = fixtures[PLANET_BAKE_VERSION];
  if (expected === undefined) throw new Error('Add a digest fixture for the new bake version');
  expect(digest(Object.values(planetPresets))).toBe(expected);
});

test('the digest notices one changed colour in the ground and in the air', () => {
  const { ocean } = planetPresets;
  const before = digest([ocean]);
  const more = ([red, green, blue]: RGB): RGB => [
    red,
    green,
    blue < 0.5 ? blue + 0.02 : blue - 0.02,
  ];
  const palette = ocean.geology.palette.map((value, i) => (i === 17 ? more(value) : value));
  const ground = { ...ocean, geology: { ...ocean.geology, palette } };
  const air = {
    ...ocean,
    atmosphere: { ...ocean.atmosphere, color: more(ocean.atmosphere.color) },
  };
  expect(digest([ground])).not.toBe(before);
  expect(digest([air])).not.toBe(before);
});

test('pixel decoding ignores compression and PNG row-filter choices', () => {
  const pixels = Uint8Array.from({ length: 8 * 4 * 4 }, (_, i) => (i * 37) & 255);
  const compressed = encodeRgbaPng(8, 4, pixels);
  const stored = encodeRgbaPng(8, 4, pixels, { deflate: null, inflate: null, toBuffer: null });
  expect(compressed).not.toEqual(stored);
  expect(decodeRgbaPng(compressed)).toEqual({ width: 8, height: 4, pixels });
  expect(decodeRgbaPng(stored)).toEqual(decodeRgbaPng(compressed));
});

/** Pixels only: compressed bytes may differ between the test runner and the host. */
function digest(definitions: readonly PlanetDefinition[]): string {
  const hash = createHash('sha256');
  for (const definition of definitions) {
    for (const [key, value] of Object.entries({
      ...bakePlanet(definition, 32),
      ...bakePlanetSphere(definition, 16),
    })) {
      if (value instanceof Uint8Array) {
        const { width, height, pixels } = decodeRgbaPng(value);
        hash.update(JSON.stringify([key, width, height]));
        hash.update(pixels);
      } else hash.update(JSON.stringify([key, value]));
    }
  }
  return hash.digest('hex');
}

/** Test-only decoder for the encoder's noninterlaced 8-bit RGBA contract. */
function decodeRgbaPng(png: Uint8Array) {
  const bytes = Buffer.from(png);
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const idat: Uint8Array[] = [];
  let width = 0,
    height = 0;
  for (let offset = 8; offset + 12 <= bytes.length; ) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (offset + 12 + length > bytes.length) throw new Error('Truncated PNG');
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      expect(length).toBe(13);
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      expect([...data.subarray(8)]).toEqual([8, 6, 0, 0, 0]);
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    offset += length + 12;
  }
  if (width === 0 || height === 0) throw new Error('Missing PNG dimensions');
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  expect(raw.length).toBe((stride + 1) * height);
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter === undefined || filter > 4) throw new Error('Invalid PNG row filter');
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const left = x >= 4 ? (pixels[i - 4] ?? 0) : 0;
      const above = y > 0 ? (pixels[i - stride] ?? 0) : 0;
      const upperLeft = x >= 4 && y > 0 ? (pixels[i - stride - 4] ?? 0) : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = above;
      else if (filter === 3) predictor = Math.floor((left + above) / 2);
      else if (filter === 4) {
        const p = left + above - upperLeft;
        const a = Math.abs(p - left),
          b = Math.abs(p - above),
          c = Math.abs(p - upperLeft);
        predictor = a <= b && a <= c ? left : b <= c ? above : upperLeft;
      }
      pixels[i] = ((raw[y * (stride + 1) + 1 + x] ?? 0) + predictor) & 255;
    }
  }
  return { width, height, pixels };
}
