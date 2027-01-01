import type { Steps } from '../steps.ts';
import { type PlanetDefinition, range } from './definition.ts';
import { type Element, FilterGraph } from './graph.ts';
import { resolvePlanet } from './resolve.ts';
import { createSvgTurbulence } from './svg-turbulence.ts';
import { buildTerrain } from './terrain.ts';

/** Executes the existing terrain graph through its palette, before relief.
 * sRGB, zero-origin domain, stitched turbulence. No Nyquist truncation in parity mode.
 * resvg mode preserves measured renderer parity; periodic mode wraps in user units.
 */
export function createFlatTerrainBake(
  definition: PlanetDefinition,
  width = 256,
  height = 128,
  domainWidth = 896,
  domainHeight = 448,
  clock: () => number = Date.now,
  mode: 'resvg' | 'periodic' = 'resvg',
  throughSurface = false,
) {
  range(width, 1, 2048, 'Width');
  range(height, 1, 2048, 'Height');
  if (!(Number.isInteger(width) && Number.isInteger(height)))
    throw new RangeError('Integer dimensions');
  const graph = new FilterGraph();
  buildTerrain(graph, resolvePlanet(definition));
  const last = throughSurface ? 'surface' : 'terrain';
  const lastUse = lastUses(graph.primitives);
  // Each of these holds 32 bytes a pixel, so one goes as soon as no later step reads it.
  const outputs = new Map<string, Float64Array>();
  let previous = new Float64Array();
  const surfaceBytes = new Uint8Array(width * height * 4);
  const waterBytes = new Uint8Array(width * height * 4);
  let done = false;
  let completed = 0;
  function* work() {
    for (const [step, node] of graph.primitives.entries()) {
      const a = node.attributes;
      const source = a.in ? outputs.get(a.in) : previous;
      const other = a.in2 ? outputs.get(a.in2) : undefined;
      const noise = node.kind === 'feTurbulence' ? createSvgTurbulence(Number(a.seed)) : undefined;
      const frequencies = (a.baseFrequency ?? '').split(/\s+/).map(Number);
      const matrix = (a.values ?? '').split(/\s+/).map(Number);
      const tables = node.children.map((child) =>
        (child.attributes.tableValues ?? '').split(/\s+/).map(Number),
      );
      const out = new Float64Array(width * height * 4);
      type Kernel = (i: number, c: number, x: number, y: number) => number;
      let kernel: Kernel;
      const arithmetic = node.kind === 'feComposite';
      if (noise) {
        const fx = frequencies[0] ?? 0,
          fy = frequencies[1] ?? fx;
        const octaves = Number(a.numOctaves),
          fractal = a.type === 'fractalNoise';
        const periodic = mode === 'periodic';
        kernel = (_i, c, x, y) =>
          noise(
            c,
            (x * domainWidth) / width,
            (y * domainHeight) / height,
            fx,
            fy,
            octaves,
            fractal,
            periodic ? domainWidth : width,
            periodic ? domainHeight : height,
            periodic ? 0 : x,
            periodic ? 0 : y,
          );
      } else if (arithmetic && a.operator === 'arithmetic') {
        const k1 = Number(a.k1 ?? 0),
          k2 = Number(a.k2 ?? 0),
          k3 = Number(a.k3 ?? 0),
          k4 = Number(a.k4 ?? 0);
        kernel = (i, c) => {
          const av = (source?.[i + c] ?? 0) * (c === 3 ? 1 : (source?.[i + 3] ?? 0));
          const bv = (other?.[i + c] ?? 0) * (c === 3 ? 1 : (other?.[i + 3] ?? 0));
          return k1 * av * bv + k2 * av + k3 * bv + k4;
        };
      } else if (node.kind === 'feOffset') {
        const dx = (Number(a.dx ?? 0) * width) / domainWidth,
          dy = (Number(a.dy ?? 0) * height) / domainHeight;
        const xs = new Int32Array(width * 2),
          ys = new Int32Array(height * 2);
        const wx = new Float64Array(width * 2),
          wy = new Float64Array(height * 2);
        for (let x = 0; x < width; x++) {
          const sx = x - dx,
            ix = Math.floor(sx);
          wx[x * 2] = 1 - sx + ix;
          wx[x * 2 + 1] = sx - ix;
          for (let k = 0; k < 2; k++)
            xs[x * 2 + k] =
              mode === 'resvg' && (ix + k < 0 || ix + k >= width)
                ? -1
                : (((ix + k) % width) + width) % width;
        }
        for (let y = 0; y < height; y++) {
          const sy = y - dy,
            iy = Math.floor(sy);
          wy[y * 2] = 1 - sy + iy;
          wy[y * 2 + 1] = sy - iy;
          for (let k = 0; k < 2; k++)
            ys[y * 2 + k] =
              mode === 'resvg' && (iy + k < 0 || iy + k >= height)
                ? -1
                : Math.max(0, Math.min(height - 1, iy + k));
        }
        const at = (x: number, y: number, c: number) =>
          x < 0 || y < 0 ? 0 : (source?.[(y * width + x) * 4 + c] ?? 0);
        kernel = (_i, c, x, y) => {
          const x0 = xs[x * 2] ?? -1,
            x1 = xs[x * 2 + 1] ?? -1;
          const y0 = ys[y * 2] ?? -1,
            y1 = ys[y * 2 + 1] ?? -1;
          return (
            (at(x0, y0, c) * (wx[x * 2] ?? 0) + at(x1, y0, c) * (wx[x * 2 + 1] ?? 0)) *
              (wy[y * 2] ?? 0) +
            (at(x0, y1, c) * (wx[x * 2] ?? 0) + at(x1, y1, c) * (wx[x * 2 + 1] ?? 0)) *
              (wy[y * 2 + 1] ?? 0)
          );
        };
      } else if (node.kind === 'feColorMatrix') {
        kernel = (i, c) => {
          let value = matrix[c * 5 + 4] ?? 0;
          for (let k = 0; k < 4; k++) value += (source?.[i + k] ?? 0) * (matrix[c * 5 + k] ?? 0);
          return value;
        };
      } else if (node.kind === 'feComponentTransfer') {
        kernel = (i, c) => {
          const input = source?.[i + c] ?? 0,
            table = tables[c];
          if (!table) return input;
          const pos = input * (table.length - 1),
            low = Math.floor(pos),
            left = table[low] ?? 0;
          return left + ((table[Math.min(low + 1, table.length - 1)] ?? left) - left) * (pos - low);
        };
      } else throw new Error(`Unsupported flat primitive: ${node.kind}`);
      const equalRows = matrix
        .slice(0, 5)
        .every((v, k) => v === matrix[k + 5] && v === matrix[k + 10]);
      const equalTables =
        JSON.stringify(tables[0]) === JSON.stringify(tables[1]) &&
        JSON.stringify(tables[0]) === JSON.stringify(tables[2]);
      const copyGrey =
        (node.kind === 'feOffset' && (yield* isGrey(source, width))) ||
        (arithmetic && (yield* isGrey(source, width)) && (yield* isGrey(other, width))) ||
        (node.kind === 'feColorMatrix' && equalRows) ||
        (node.kind === 'feComponentTransfer' && equalTables && (yield* isGrey(source, width)));
      yield;
      const quantize = noise ? Math.round : Math.floor;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          for (let c = noise ? 3 : 0; c < 4; c++)
            out[i + c] =
              copyGrey && (c === 1 || c === 2)
                ? (out[i] ?? 0)
                : quantize(255 * Math.max(0, Math.min(1, kernel(i, c, x, y)))) / 255;
          if (arithmetic)
            for (let c = 0; c < 3; c++)
              out[i + c] = Math.min(out[i + 3] ?? 0, out[i + c] ?? 0) / ((out[i + 3] ?? 0) || 1);
        }
        completed++;
        yield;
      }
      previous = out;
      if (a.result === 'height') yield* fillWater(waterBytes, out, width);
      if (a.result) outputs.set(a.result, out);
      for (const name of outputs.keys()) if ((lastUse.get(name) ?? 0) <= step) outputs.delete(name);
      if (a.result === last) break;
    }
    const rowLen = width * 4;
    for (let y = 0; y < height; y++) {
      const start = y * rowLen;
      const end = start + rowLen;
      for (let i = start; i < end; i++) {
        surfaceBytes[i] = Math.round((previous[i] ?? 0) * 255);
      }
      if (y % 16 === 15) yield;
    }
    outputs.clear();
    previous = new Float64Array();
    done = true;
  }
  const iterator = work();
  return {
    step(budgetMs: number) {
      range(budgetMs, 0.01, 1000, 'Budget');
      const start = clock();
      while (!done && clock() - start < budgetMs) iterator.next();
      return { done, progress: done ? 1 : completed / (height * 5 + 1) };
    },
    water() {
      if (!done) throw new Error('Terrain not complete');
      return new Uint8Array(waterBytes);
    },
    result() {
      if (!done) throw new Error('Terrain not complete');
      return new Uint8Array(surfaceBytes);
    },
  };
}

/** The last step that reads each named result. */
function lastUses(steps: readonly Element[]): ReadonlyMap<string, number> {
  const uses = new Map<string, number>();
  for (const [step, { attributes }] of steps.entries())
    for (const name of [attributes.in, attributes.in2]) if (name) uses.set(name, step);
  return uses;
}

/** Water lies where the ground is low; waits after each sixteenth row. */
function* fillWater(water: Uint8Array, heights: Float64Array, width: number): Steps<void> {
  const part = width * 4 * 16;
  for (let start = 0; start < water.length; start += part) {
    const end = Math.min(water.length, start + part);
    water.fill(255, start, end);
    for (let i = start; i < end; i += 4)
      water[i + 3] = Math.floor(255 * Math.max(0, Math.min(1, 21 - 48 * (heights[i] ?? 0))));
    yield;
  }
}

/** Whether the three colors of every pixel are equal; waits after each eighth row. */
function* isGrey(pixels: Float64Array | undefined, width: number): Steps<boolean> {
  if (!pixels) return true;
  const part = width * 4 * 8;
  for (let start = 0; start < pixels.length; start += part) {
    const end = Math.min(pixels.length, start + part);
    for (let i = start; i < end; i += 4)
      if (pixels[i] !== pixels[i + 1] || pixels[i] !== pixels[i + 2]) return false;
    yield;
  }
  return true;
}
