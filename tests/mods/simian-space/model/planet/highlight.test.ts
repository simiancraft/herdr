import { expect, test } from 'bun:test';
import { planetPresets } from '../../../../../src/mods/simian-space/model/planet/presets.ts';
import { resolvePlanet } from '../../../../../src/mods/simian-space/model/planet/resolve.ts';

const byte = (share: number): number => Math.round(Math.min(1, Math.max(0, share)) * 255) / 255;

/**
 * The largest bend between neighbors in the row through the middle of the highlight, in steps of
 * 255, as the filter draws it: directions in 8 bits, to the power of 51, then blurred.
 */
function unevenness(pixels: number, blur: number): number {
  const { geometry, light } = resolvePlanet(planetPresets.ocean);
  const [a = 0, b = 0, c = 0, , offset = 0] = light.specular.split(' ').map(Number);
  const sharp = Array.from({ length: pixels }, (_, column) => {
    const x = (((column + 0.5) * 896) / pixels - geometry.center) / geometry.radius;
    const y = -b / 2;
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const toward = byte((1 - x) / 2) * a + byte((1 - y) / 2) * b + byte(z) * c + offset;
    return byte(0.52 * byte(toward) ** 51) * 255;
  });
  const deviation = (blur * pixels) / 896;
  const reach = Math.ceil(4 * deviation);
  const soft = sharp.map((_, column) => {
    let sum = 0;
    let weights = 0;
    for (let away = -reach; away <= reach; away += 1) {
      const weight = Math.exp(-0.5 * (away / deviation) ** 2);
      sum += weight * (sharp[column + away] ?? 0);
      weights += weight;
    }
    return sum / weights;
  });
  const bends = soft.map((value, at) =>
    Math.abs((soft[at - 1] ?? value) + (soft[at + 1] ?? value) - 2 * value),
  );
  return Math.max(...bends);
}

test('the highlight is smooth at the sizes in which a turning planet is drawn large', () => {
  const { glintBlur } = resolvePlanet(planetPresets.ocean).lengths;
  for (const pixels of [256, 320]) {
    expect(unevenness(pixels, 3.25), `${pixels} px, the grid`).toBeGreaterThan(4);
    expect(unevenness(pixels, glintBlur), `${pixels} px`).toBeLessThan(2);
  }
});
