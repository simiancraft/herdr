import { type PlanetDefinition, range } from './definition.ts';
import { createFlatTerrainBake } from './flat-terrain.ts';
import { createFlatWeatherBake } from './flat-weather.ts';
import { periodicBorder } from './periodic-border.ts';
import { encodePngRows, type Rest } from './png-rows.ts';

/** Include in disk cache keys. Bump when texture or sphere bytes can change.
 * The matching versioned digest fixture covers both bake outputs.
 */
export const PLANET_BAKE_VERSION = 'light-1';

/** Periodic terrain and weather from the shared flat graph. */
export function createPlanetBake(
  definition: PlanetDefinition,
  width = 256,
  clock: () => number = Date.now,
  options: { readonly weatherSourceWidth?: number; readonly weatherOnly?: boolean } = {},
) {
  range(width, 32, 2048, 'Texture width');
  if (width % 2 !== 0) throw new RangeError('Texture width must be an even integer');
  const height = width / 2;
  const surface = new Uint8Array(width * height * 4);
  const water = new Uint8Array(surface.length);
  const clouds = new Uint8Array(surface.length);
  let completed = 0;
  let output:
    | {
        width: number;
        height: number;
        surface: Uint8Array;
        water: Uint8Array;
        clouds: Uint8Array;
        highClouds: Uint8Array;
      }
    | undefined;
  const highClouds = new Uint8Array(clouds.length);
  function* work(): Generator<Rest | undefined> {
    const weatherJob = createFlatWeatherBake(definition, width, height, Date.now, {
      sourceWidth: options.weatherSourceWidth,
    });
    while (!weatherJob.step(1).done) yield;
    clouds.set(weatherJob.result());
    highClouds.set(clouds);
    // Split optical depth equally: the two layers reproduce coverage at phase zero.
    // Their integer turn rates separate them without increasing the initial coverage.
    for (let i = 3; i < clouds.length; i += 4) {
      const alpha = Math.round(255 * (1 - Math.sqrt(1 - (clouds[i] ?? 0) / 255)));
      clouds[i] = alpha;
      highClouds[i] = alpha;
      completed++;
      if (i % 256 === 255) yield;
    }
    yield;
    if (!options.weatherOnly) {
      const terrainJob = createFlatTerrainBake(
        definition,
        width,
        height,
        896,
        448,
        Date.now,
        'periodic',
        true,
      );
      while (!terrainJob.step(1).done) yield;
      yield;
      surface.set(terrainJob.result());
      yield;
      water.set(terrainJob.water());
      yield;
    }
    const encodedSurface = options.weatherOnly
      ? new Uint8Array()
      : yield* encodePngRows(width * 2, height, periodicBorder(surface, width, height));
    yield;
    const encodedWater = options.weatherOnly
      ? new Uint8Array()
      : yield* encodePngRows(width * 2, height, periodicBorder(water, width, height));
    yield;
    const encodedClouds = yield* encodePngRows(
      width * 2,
      height,
      periodicBorder(clouds, width, height),
    );
    yield;
    const encodedHigh = yield* encodePngRows(
      width * 2,
      height,
      periodicBorder(highClouds, width, height),
    );
    output = {
      width,
      height,
      surface: encodedSurface,
      water: encodedWater,
      clouds: encodedClouds,
      highClouds: encodedHigh,
    };
  }
  const iterator = work();
  return {
    /** Cooperative budget: up to 16 pixels or one PNG encoding can overrun it. */
    step(budgetMs: number) {
      range(budgetMs, 0.01, 1000, 'Slice budget');
      const start = clock();
      while (!output && clock() - start < budgetMs) if (iterator.next().value === 'rest') break;
      return {
        done: output !== undefined,
        progress: output ? 1 : completed / (width * height + 1),
      };
    },
    result() {
      if (!output) throw new Error('Bake is not complete');
      return output;
    },
  };
}

/** Synchronous convenience wrapper; use createPlanetBake in a UI runtime. */
export function bakePlanet(definition: PlanetDefinition, width = 256) {
  const job = createPlanetBake(definition, width);
  while (!job.step(1000).done) {
    /* Finish all cooperative slices. */
  }
  return job.result();
}
