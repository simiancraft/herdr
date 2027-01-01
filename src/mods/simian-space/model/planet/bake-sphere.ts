import { type PlanetDefinition, range } from './definition.ts';
import { encodePngRows, type Rest } from './png-rows.ts';
import { resolvePlanet } from './resolve.ts';
import { stillLightPixels } from './still-light.ts';

/** Cache by definition and raster size. All lengths remain in the 896-unit viewBox. */
export function createPlanetSphereBake(
  definition: PlanetDefinition,
  size: number,
  clock: () => number = Date.now,
) {
  const planet = resolvePlanet(definition);
  const { geometry } = planet;
  range(size, 8, 2048, 'Raster size');
  if (!Number.isInteger(size)) throw new RangeError('Raster size must be an integer');
  const map = new Uint8Array(size * size * 4);
  const scale = geometry.radius * 2.08;
  let completed = 0;
  let output:
    | { size: number; map: Uint8Array; light: Uint8Array; air: Uint8Array; glint: Uint8Array }
    | undefined;
  function* work(): Generator<Rest | undefined> {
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
        const i = (row * size + column) * 4;
        map[i] = Math.round(255 * (0.5 + dx / scale));
        map[i + 1] = Math.round(255 * (0.5 + dy / scale));
        map[i + 2] = 128;
        map[i + 3] = 255;
        completed++;
        if (column % 16 === 15) yield;
      }
    }
    yield;
    const mapPng = yield* encodePngRows(size, size, map);
    const still = yield* stillLightPixels(planet, size);
    const light = yield* encodePngRows(size, size, still.light);
    const air = yield* encodePngRows(size, size, still.air);
    const glint = yield* encodePngRows(size, size, still.glint);
    output = { size, map: mapPng, light, air, glint };
  }
  const iterator = work();
  return {
    step(budgetMs: number) {
      range(budgetMs, 0.01, 1000, 'Slice budget');
      const start = clock();
      while (!output && clock() - start < budgetMs) if (iterator.next().value === 'rest') break;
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
