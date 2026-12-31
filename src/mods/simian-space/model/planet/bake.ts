import { fbm3 } from '../body/noise.ts';
import { encodeRgbaPng } from '../body/png.ts';
import { type PlanetDefinition, range } from './definition.ts';
import { resolvePlanet } from './resolve.ts';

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
  function* work() {
    for (let row = 0; row < height; row++) {
      const latitude = ((row + 0.5) / height - 0.5) * Math.PI;
      const y = Math.sin(latitude);
      const radius = Math.cos(latitude);
      for (let column = 0; column < width; column++) {
        const x = radius * (sin[column] ?? 0);
        const z = radius * (cos[column] ?? 0);
        const continent = fbm3(x * frequency, y * frequency, z * frequency, seeds.continents, 8);
        const rock = fbm3(x * 35, y * 35, z * 35, seeds.rock, 5);
        const elevation = clamp(
          2.45 * (continent * (1 - rockMix) + rock * rockMix) - 0.375 - definition.geology.seaLevel,
        );
        const position = elevation * 40;
        const low = Math.floor(position);
        const a = definition.geology.palette[low] ?? [0, 0, 0];
        const b = definition.geology.palette[Math.min(40, low + 1)] ?? a;
        const wind = fbm3(x * 3, y * 4, z * 3, seeds.wind, 5) - 0.5;
        const pressure = fbm3(x * 4 + wind, y * 7, z * 4 - wind, seeds.pressure, 6);
        const vapor = fbm3(x * 25 + wind * 4, y * 55, z * 25 - wind * 4, seeds.vapor, 5);
        const coverage = clamp((pressure * 0.56 + vapor * 0.44) * cloud.gain + cloud.bias);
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
        completed++;
        if (column % 16 === 15) yield;
      }
    }
    yield;
    const encodedSurface = encodeRgbaPng(width, height, surface);
    yield;
    const encodedWater = encodeRgbaPng(width, height, water);
    yield;
    const encodedClouds = encodeRgbaPng(width, height, clouds);
    output = { width, height, surface: encodedSurface, water: encodedWater, clouds: encodedClouds };
  }
  const sin = new Float64Array(width),
    cos = new Float64Array(width);
  for (let x = 0; x < width; x++) {
    const angle = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
    sin[x] = Math.sin(angle);
    cos[x] = Math.cos(angle);
  }
  let completed = 0;
  let output:
    | { width: number; height: number; surface: Uint8Array; water: Uint8Array; clouds: Uint8Array }
    | undefined;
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
