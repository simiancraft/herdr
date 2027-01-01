import { type PlanetDefinition, range } from './definition.ts';
import { FilterGraph } from './graph.ts';
import { resolvePlanet } from './resolve.ts';
import { buildWeather } from './weather.ts';
import { createWeatherSourceBake } from './weather-source.ts';

/** Shared weather graph through coverage. Longitude wraps, latitude clamps.
 * Full-resolution resvg mode uses transparent displacement outside the raster.
 */
export function createFlatWeatherBake(
  definition: PlanetDefinition,
  width = 256,
  height = 128,
  clock: () => number = Date.now,
  options: {
    readonly sourceWidth?: number | undefined;
    readonly nyquist?: boolean;
    readonly mode?: 'periodic' | 'resvg';
    readonly allChannels?: boolean;
  } = {},
) {
  const sw = options.sourceWidth ?? Math.max(16, width / 2);
  const sh = Math.max(1, Math.round((sw * height) / width));
  const mode = options.mode ?? 'periodic';
  const graph = new FilterGraph();
  const surface = graph.add('feFlood', { result: 'surface' }, 'flat', 'color');
  buildWeather(graph, surface, resolvePlanet(definition));
  const fields = new Map<string, Uint8Array>();
  const output = new Uint8Array(width * height * 4);
  let done = false;
  let rows = 0;
  function* work() {
    for (const source of ['wind', 'pressure', 'vapor'] as const) {
      const job = createWeatherSourceBake(definition, source, sw, sh, mode, Date.now, {
        channels: options.allChannels || source === 'wind' ? [0, 1, 2, 3] : [3],
        nyquist: options.nyquist ?? false,
      });
      while (!job.step(1).done) yield;
      const pixels = job.result();
      if (source === 'wind') {
        // resvg passes its premultiplied turbulence pixmap to displacement.
        for (let i = 0; i < pixels.length; i += 4) {
          for (let c = 0; c < 3; c++)
            pixels[i + c] = Math.round(((pixels[i + c] ?? 0) * (pixels[i + 3] ?? 0)) / 255);
          if (i % 4096 === 4092) yield;
        }
      }
      fields.set(source, pixels);
      yield;
    }
    for (const node of graph.primitives) {
      if (node.kind !== 'feDisplacementMap') continue;
      const a = node.attributes;
      const input = fields.get(a.in ?? '');
      const wind = fields.get(a.in2 ?? '');
      if (!(input && wind)) throw new Error('Missing weather field');
      const pixels = new Uint8Array(width * height);
      const channel = (name: string | undefined) => 'RGBA'.indexOf(name ?? 'A');
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const wx = sample(
            wind,
            sw,
            sh,
            (x * sw) / width,
            (y * sh) / height,
            channel(a.xChannelSelector),
          );
          const wy = sample(
            wind,
            sw,
            sh,
            (x * sw) / width,
            (y * sh) / height,
            channel(a.yChannelSelector),
          );
          // The host adapter takes sqrt(scale), compensating resvg's squared scale.
          const dx = Math.round(x + ((wx / 255 - 0.5) * Number(a.scale) * width) / 896);
          const dy = Math.round(y + ((wy / 255 - 0.5) * Number(a.scale) * height) / 448);
          pixels[y * width + x] =
            mode === 'resvg' && (dx < 0 || dx >= width || dy < 0 || dy >= height)
              ? 0
              : sample(input, sw, sh, (dx * sw) / width, (dy * sh) / height, 3);
        }
        yield;
      }
      fields.set(a.result ?? '', pixels);
    }
    const mix = graph.primitives.find(
      (n) => n.kind === 'feComposite' && n.attributes.operator === 'arithmetic',
    );
    const matrix = graph.primitives.find((n) => n.attributes.result === 'clouds');
    if (!(mix && matrix)) throw new Error('Missing coverage graph');
    const fronts = fields.get(mix.attributes.in ?? '');
    const wisps = fields.get(mix.attributes.in2 ?? '');
    const values = (matrix.attributes.values ?? '').split(/\s+/).map(Number);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const density = Math.floor(
          Number(mix.attributes.k2) * (fronts?.[i] ?? 0) +
            Number(mix.attributes.k3) * (wisps?.[i] ?? 0),
        );
        for (let c = 0; c < 4; c++)
          output[4 * i + c] = Math.floor(
            255 *
              Math.max(
                0,
                Math.min(1, (values[c * 5 + 4] ?? 0) + ((values[c * 5 + 3] ?? 0) * density) / 255),
              ),
          );
      }
      rows++;
      yield;
    }
    done = true;
  }
  const iterator = work();
  return {
    step(budgetMs: number) {
      range(budgetMs, 0.01, 1000, 'Budget');
      const start = clock();
      while (!done && clock() - start < budgetMs) iterator.next();
      return { done, progress: done ? 1 : rows / (height + 1) };
    },
    result() {
      if (!done) throw new Error('Weather not complete');
      return output;
    },
  };
}

function sample(
  pixels: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  channel: number,
) {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const at = (dx: number, dy: number) =>
    pixels[
      (Math.max(0, Math.min(height - 1, dy)) * width + (((dx % width) + width) % width)) * 4 +
        channel
    ] ?? 0;
  const top = at(ix, iy) * (1 - x + ix) + at(ix + 1, iy) * (x - ix);
  const bottom = at(ix, iy + 1) * (1 - x + ix) + at(ix + 1, iy + 1) * (x - ix);
  return Math.round(top * (1 - y + iy) + bottom * (y - iy));
}
