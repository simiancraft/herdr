import { type PlanetDefinition, range } from './definition.ts';
import { FilterGraph } from './graph.ts';
import { motionAt } from './motion.ts';
import { resolvePlanet } from './resolve.ts';
import { createSvgTurbulence } from './svg-turbulence.ts';
import { weatherFields } from './weather-fields.ts';

/** Executes a weather source from the shared graph into straight sRGB RGBA bytes.
 * Periodic mode is for textures; resvg mode is for isolated renderer comparisons.
 * Coverage and domain displacement are intentionally not implemented here.
 */
export function createWeatherSourceBake(
  definition: PlanetDefinition,
  source: 'wind' | 'pressure' | 'vapor',
  width = 256,
  height = 128,
  mode: 'periodic' | 'resvg' = 'periodic',
  clock: () => number = Date.now,
) {
  range(width, 1, 2048, 'Width');
  range(height, 1, 2048, 'Height');
  if (!(Number.isInteger(width) && Number.isInteger(height)))
    throw new RangeError('Integer dimensions');
  const graph = new FilterGraph();
  weatherFields(graph, motionAt(), resolvePlanet(definition));
  const node = graph.primitives.find(
    (n) => n.attributes.result === source && n.kind === 'feTurbulence',
  );
  if (!node) throw new Error('Missing weather source');
  const a = node.attributes;
  const frequency = (a.baseFrequency ?? '').split(/\s+/).map(Number);
  const sample = createSvgTurbulence(Number(a.seed));
  const pixels = new Uint8Array(width * height * 4);
  let cursor = 0;
  return {
    step(budgetMs: number) {
      range(budgetMs, 0.01, 1000, 'Budget');
      const start = clock();
      while (cursor < width * height && clock() - start < budgetMs) {
        const end = Math.min(width * height, cursor + 16);
        for (; cursor < end; cursor++) {
          const x = cursor % width,
            y = Math.floor(cursor / width);
          for (let c = 0; c < 4; c++)
            pixels[cursor * 4 + c] = Math.round(
              255 *
                Math.max(
                  0,
                  Math.min(
                    1,
                    sample(
                      c,
                      (x * 896) / width,
                      (y * 448) / height,
                      frequency[0] ?? 0,
                      frequency[1] ?? frequency[0] ?? 0,
                      Number(a.numOctaves),
                      a.type === 'fractalNoise',
                      mode === 'periodic' ? 896 : width,
                      mode === 'periodic' ? 448 : height,
                      mode === 'periodic' ? 0 : x,
                      mode === 'periodic' ? 0 : y,
                    ),
                  ),
                ),
            );
        }
      }
      return { done: cursor === width * height, progress: cursor / (width * height) };
    },
    result() {
      if (cursor !== width * height) throw new Error('Weather source not complete');
      return pixels;
    },
  };
}
