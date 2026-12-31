import { encodeRgbaPng } from '../body/png.ts';
import { type PlanetDefinition, range } from './definition.ts';
import { resolvePlanet } from './resolve.ts';

/** Cache by definition and raster size. All lengths remain in the 896-unit viewBox. */
export function createPlanetSphereBake(
  definition: PlanetDefinition,
  size: number,
  clock: () => number = Date.now,
) {
  const { geometry, atmosphere } = resolvePlanet(definition);
  range(size, 8, 2048, 'Raster size');
  if (!Number.isInteger(size)) throw new RangeError('Raster size must be an integer');
  const map = new Uint8Array(size * size * 4);
  const light = new Uint8Array(map.length);
  const air = new Uint8Array(map.length);
  const glint = new Uint8Array(map.length);
  const length = Math.hypot(...definition.lighting.direction);
  const [lx, ly, lz] = definition.lighting.direction.map((v) => v / length) as [
    number,
    number,
    number,
  ];
  const half = Math.hypot(lx, ly, lz + 1);
  const scale = geometry.radius * 2.08;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  let completed = 0;
  let output:
    | { size: number; map: Uint8Array; light: Uint8Array; air: Uint8Array; glint: Uint8Array }
    | undefined;
  function* work() {
    for (let row = 0; row < size; row++) {
      for (let column = 0; column < size; column++) {
        const px = ((column + 0.5) * 896) / size;
        const py = ((row + 0.5) * 896) / size;
        const x = (px - 448) / geometry.radius;
        const y = (py - 448) / geometry.radius;
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        const inside = x * x + y * y < 1;
        const dx = inside ? 448 + (Math.atan2(x, z) / Math.PI) * 2 * geometry.radius - px : 0;
        const dy = inside ? 448 + (Math.asin(y) / Math.PI) * 2 * geometry.radius - py : 0;
        const sun = clamp(x * lx + y * ly + z * lz);
        const spec = half < 1e-9 ? 0 : 0.52 * clamp((x * lx + y * ly + z * (lz + 1)) / half) ** 51;
        const i = (row * size + column) * 4;
        map[i] = Math.round(255 * (0.5 + dx / scale));
        map[i + 1] = Math.round(255 * (0.5 + dy / scale));
        map[i + 2] = 128;
        map[i + 3] = 255;
        for (const channel of [0, 1, 2] as const) {
          const ambient = [0.01, 0.02, 0.04][channel] ?? 0;
          const exponent = [0.56, 0.53, 0.5][channel] ?? 0.5;
          const diffuse = (1 - ambient) * sun ** exponent + ambient;
          light[i + channel] = Math.round(255 * diffuse);
          air[i + channel] = Math.round(
            255 *
              clamp(
                diffuse *
                  ((atmosphere.amplitude[channel] ?? 0) *
                    (1 - z) ** ([5.5, 3.8, 2.2][channel] ?? 2.2) +
                    (atmosphere.offset[channel] ?? 0)),
              ),
          );
          glint[i + channel] = Math.round(255 * ([0.95, 0.94, 0.88][channel] ?? 1));
        }
        light[i + 3] = 255;
        air[i + 3] = 255;
        glint[i + 3] = Math.round(255 * spec);
        completed++;
        if (column % 16 === 15) yield;
      }
    }
    yield;
    const mapPng = encodeRgbaPng(size, size, map);
    yield;
    const lightPng = encodeRgbaPng(size, size, light);
    yield;
    const airPng = encodeRgbaPng(size, size, air);
    yield;
    const glintPng = encodeRgbaPng(size, size, glint);
    output = { size, map: mapPng, light: lightPng, air: airPng, glint: glintPng };
  }
  const iterator = work();
  return {
    step(budgetMs: number) {
      range(budgetMs, 0.01, 1000, 'Slice budget');
      const start = clock();
      while (!output && clock() - start < budgetMs) iterator.next();
      return { done: output !== undefined, progress: output ? 1 : completed / (size * size + 1) };
    },
    result() {
      if (!output) throw new Error('Sphere bake is not complete');
      return output;
    },
  };
}

/** Synchronous wrapper; UI callers should use createPlanetSphereBake. */
export function bakePlanetSphere(definition: PlanetDefinition, size: number) {
  const job = createPlanetSphereBake(definition, size);
  while (!job.step(1000).done) {
    /* Complete the cooperative job. */
  }
  return job.result();
}
