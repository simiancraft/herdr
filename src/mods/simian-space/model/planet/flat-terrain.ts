import { type PlanetDefinition, range } from './definition.ts';
import { FilterGraph } from './graph.ts';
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
  const outputs = new Map<string, Float64Array>();
  let previous = new Float64Array(width * height * 4);
  let done = false;
  let completed = 0;
  function* work() {
    for (const node of graph.primitives) {
      const a = node.attributes;
      const source = a.in ? outputs.get(a.in) : previous;
      const other = a.in2 ? outputs.get(a.in2) : undefined;
      const noise = node.kind === 'feTurbulence' ? createSvgTurbulence(Number(a.seed)) : undefined;
      const frequencies = (a.baseFrequency ?? '').split(/\s+/).map(Number);
      const matrix = (a.values ?? '').split(/\s+/).map(Number);
      const tables = node.children.map((child) =>
        (child.attributes.tableValues ?? '').split(/\s+/).map(Number),
      );
      const out = new Float64Array(previous.length);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          for (let c = 0; c < 4; c++) {
            let value = 0;
            if (noise && c !== 3) continue;
            if (noise)
              value = noise(
                c,
                (x * domainWidth) / width,
                (y * domainHeight) / height,
                frequencies[0] ?? 0,
                frequencies[1] ?? frequencies[0] ?? 0,
                Number(a.numOctaves),
                a.type === 'fractalNoise',
                mode === 'periodic' ? domainWidth : width,
                mode === 'periodic' ? domainHeight : height,
                mode === 'periodic' ? 0 : x,
                mode === 'periodic' ? 0 : y,
              );
            else if (node.kind === 'feComposite' && a.operator === 'arithmetic') {
              const av = (source?.[i + c] ?? 0) * (c === 3 ? 1 : (source?.[i + 3] ?? 0));
              const bv = (other?.[i + c] ?? 0) * (c === 3 ? 1 : (other?.[i + 3] ?? 0));
              value =
                Number(a.k1 ?? 0) * av * bv +
                Number(a.k2 ?? 0) * av +
                Number(a.k3 ?? 0) * bv +
                Number(a.k4 ?? 0);
            } else if (node.kind === 'feOffset') {
              const sx = x - (Number(a.dx ?? 0) * width) / domainWidth;
              const sy = y - (Number(a.dy ?? 0) * height) / domainHeight;
              const ix = Math.floor(sx),
                iy = Math.floor(sy);
              const at = (xx: number, yy: number) => {
                if (mode === 'resvg' && (xx < 0 || xx >= width || yy < 0 || yy >= height)) return 0;
                return (
                  source?.[
                    (Math.max(0, Math.min(height - 1, yy)) * width +
                      (((xx % width) + width) % width)) *
                      4 +
                      c
                  ] ?? 0
                );
              };
              value =
                (at(ix, iy) * (1 - sx + ix) + at(ix + 1, iy) * (sx - ix)) * (1 - sy + iy) +
                (at(ix, iy + 1) * (1 - sx + ix) + at(ix + 1, iy + 1) * (sx - ix)) * (sy - iy);
            } else if (node.kind === 'feColorMatrix') {
              value = matrix[c * 5 + 4] ?? 0;
              for (let k = 0; k < 4; k++)
                value += (source?.[i + k] ?? 0) * (matrix[c * 5 + k] ?? 0);
            } else if (node.kind === 'feComponentTransfer') {
              const input = source?.[i + c] ?? 0;
              const table = tables[c];
              if (!table) value = input;
              else {
                const pos = input * (table.length - 1);
                const low = Math.floor(pos);
                const left = table[low] ?? 0;
                value =
                  left +
                  ((table[Math.min(low + 1, table.length - 1)] ?? left) - left) * (pos - low);
              }
            } else throw new Error(`Unsupported flat primitive: ${node.kind}`);
            out[i + c] =
              (noise ? Math.round : Math.floor)(255 * Math.max(0, Math.min(1, value))) / 255;
          }
          if (node.kind === 'feComposite')
            for (let c = 0; c < 3; c++)
              out[i + c] = Math.min(out[i + 3] ?? 0, out[i + c] ?? 0) / ((out[i + 3] ?? 0) || 1);
        }
        completed++;
        yield;
      }
      previous = out;
      if (a.result) outputs.set(a.result, out);
      if (a.result === (throughSurface ? 'surface' : 'terrain')) break;
    }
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
      const heights = outputs.get('height');
      return Uint8Array.from(previous, (_, i) =>
        i % 4 === 3
          ? Math.floor(255 * Math.max(0, Math.min(1, 21 - 48 * (heights?.[i - 3] ?? 0))))
          : 255,
      );
    },
    result() {
      if (!done) throw new Error('Terrain not complete');
      return Uint8Array.from(previous, (v) => Math.round(v * 255));
    },
  };
}
