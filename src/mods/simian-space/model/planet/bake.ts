import { fbm3 } from '../body/noise.ts';
import { encodeRgbaPng } from '../body/png.ts';
import { terrainElevation } from './baked-fields.ts';
import { type PlanetDefinition, range } from './definition.ts';
import { createFlatTerrainBake } from './flat-terrain.ts';
import { resolvePlanet } from './resolve.ts';

/** Include in disk cache keys. Bump when texture or sphere bytes can change.
 * The matching versioned digest fixture covers both bake outputs.
 */
export const PLANET_BAKE_VERSION = 'periodic-1';

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Whole-sphere value noise, not SVG turbulence parity. Pixel centers wrap at longitude. */
export function createPlanetBake(
  definition: PlanetDefinition,
  width = 256,
  clock: () => number = Date.now,
) {
  const resolved = resolvePlanet(definition);
  range(width, 32, 2048, 'Texture width');
  if (width % 2 !== 0) throw new RangeError('Texture width must be an even integer');
  const height = width / 2;
  const surface = new Uint8Array(width * height * 4);
  const water = new Uint8Array(surface.length);
  const clouds = new Uint8Array(surface.length);
  const { seeds, rockMix, cloud } = resolved;
  const frequency = 3.5 / definition.geology.continentSize;
  const sin = new Float64Array(width),
    cos = new Float64Array(width);
  for (let x = 0; x < width; x++) {
    const angle = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
    sin[x] = Math.sin(angle);
    cos[x] = Math.cos(angle);
  }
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
  const elevations = new Float32Array(width * height);
  const highClouds = new Uint8Array(clouds.length);
  function* work() {
    for (let row = 0; row < height; row++) {
      const latitude = ((row + 0.5) / height - 0.5) * Math.PI;
      const y = Math.sin(latitude);
      const radius = Math.cos(latitude);
      for (let column = 0; column < width; column++) {
        const x = radius * (sin[column] ?? 0);
        const z = radius * (cos[column] ?? 0);
        const elevation = terrainElevation(
          x,
          y,
          z,
          frequency,
          seeds.continents,
          seeds.rock,
          rockMix,
          definition.geology.seaLevel,
        );
        elevations[row * width + column] = elevation;
        const position = elevation * 40;
        const low = Math.floor(position);
        const a = definition.geology.palette[low] ?? [0, 0, 0];
        const b = definition.geology.palette[Math.min(40, low + 1)] ?? a;
        const wind = fbm3(x * 3, y * 4, z * 3, seeds.wind, 5) - 0.5;
        const pressure = fbm3(x * 4 + wind, y * 7, z * 4 - wind, seeds.pressure, 6);
        const vapor = fbm3(x * 25 + wind * 4, y * 55, z * 25 - wind * 4, seeds.vapor, 5);
        const coverage = smoothCoverage((pressure * 0.56 + vapor * 0.44) * cloud.gain + cloud.bias);
        const i = (row * width + column) * 4;
        for (let channel = 0; channel < 3; channel++) {
          surface[i + channel] = Math.round(
            255 * ((a[channel] ?? 0) + ((b[channel] ?? 0) - (a[channel] ?? 0)) * (position - low)),
          );
          water[i + channel] = 255;
          clouds[i + channel] = channel === 0 ? 252 : 255;
        }
        surface[i + 3] = 255;
        water[i + 3] = Math.round(255 * clamp(21 - 48 * elevation));
        clouds[i + 3] = Math.round(255 * coverage);
        highClouds[i] = 252;
        highClouds[i + 1] = 255;
        highClouds[i + 2] = 255;
        highClouds[i + 3] = Math.round(
          100 * smoothCoverage((vapor * 0.7 + pressure * 0.3) * cloud.gain + cloud.bias),
        );
        completed++;
        if (column % 16 === 15) yield;
      }
    }
    yield;
    const direction = definition.lighting.direction;
    const dx = direction[0] < 0 ? -1 : 1;
    const dy = direction[1] < 0 ? -1 : 1;
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const i = row * width + col;
        const neighbor =
          Math.max(0, Math.min(height - 1, row + dy)) * width + ((col + dx + width) % width);
        const relief = Math.max(
          0.65,
          Math.min(1.35, 1 + ((elevations[i] ?? 0) - (elevations[neighbor] ?? 0)) * 2),
        );
        for (let c = 0; c < 3; c++)
          surface[i * 4 + c] = Math.min(255, Math.round((surface[i * 4 + c] ?? 0) * relief));
      }
      yield;
    }
    const terrainJob = createFlatTerrainBake(
      definition,
      width,
      height,
      896,
      448,
      Date.now,
      'periodic',
    );
    while (!terrainJob.step(1).done) yield;
    surface.set(terrainJob.result());
    water.set(terrainJob.water());
    yield;
    const encodedSurface = encodeRgbaPng(width, height, surface);
    yield;
    const encodedWater = encodeRgbaPng(width, height, water);
    yield;
    const encodedClouds = encodeRgbaPng(width, height, clouds);
    yield;
    const encodedHigh = encodeRgbaPng(width, height, highClouds);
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
      while (!output && clock() - start < budgetMs) iterator.next();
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

function smoothCoverage(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}
