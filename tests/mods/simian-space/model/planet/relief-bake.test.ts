import { expect, test } from 'bun:test';
import { inflateSync } from 'node:zlib';
import { createFlatTerrainBake } from '../../../../../src/mods/simian-space/model/planet/flat-terrain.ts';
import { encodePngRows } from '../../../../../src/mods/simian-space/model/planet/png-rows.ts';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';

test('row encoder compresses in a slice of its own and preserves pixels', () => {
  const pixels = Uint8Array.from({ length: 32 * 16 * 4 }, (_, i) => i % 251);
  const job = encodePngRows(32, 16, pixels);
  for (let y = 0; y < 16; y++) expect(job.next()).toEqual({ done: false, value: undefined });
  // One rest before the host compresses and one after it.
  expect(job.next()).toEqual({ done: false, value: 'rest' });
  expect(job.next()).toEqual({ done: false, value: 'rest' });
  const result = job.next();
  expect(result.done).toBe(true);
  if (!result.done) throw new Error('Incomplete');
  expect(result.value.length).toBeLessThan(pixels.length);
  const png = Buffer.from(result.value);
  const parts: Uint8Array[] = [];
  for (let o = 8; o < png.length; ) {
    const n = png.readUInt32BE(o);
    if (png.toString('ascii', o + 4, o + 8) === 'IDAT') parts.push(png.subarray(o + 8, o + 8 + n));
    o += n + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  for (let y = 0; y < 16; y++)
    expect(raw.subarray(y * 129 + 1, (y + 1) * 129)).toEqual(
      Buffer.from(pixels.subarray(y * 128, (y + 1) * 128)),
    );
});
test('relief changes colour without changing the water mask', () => {
  const run = (surface: boolean) => {
    const j = createFlatTerrainBake(
      planetPresets.arid,
      32,
      16,
      896,
      448,
      Date.now,
      'periodic',
      surface,
    );
    while (!j.step(1000).done) {}
    return { pixels: j.result(), water: j.water() };
  };
  const before = run(false),
    after = run(true);
  expect(after.water).toEqual(before.water);
  expect(after.pixels).not.toEqual(before.pixels);
});
