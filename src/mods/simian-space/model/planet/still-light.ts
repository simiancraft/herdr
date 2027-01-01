import { HAZE_EXPONENTS } from './atmosphere.ts';
import { DAYLIGHT } from './daylight.ts';
import { depthOffsets } from './normals.ts';
import { HIGHLIGHT } from './reflection.ts';
import type { ResolvedPlanet } from './resolve.ts';

/** Light, haze, and highlight stay in place while the planet turns below them. */
interface StillLight {
  readonly light: Uint8Array;
  readonly air: Uint8Array;
  readonly glint: Uint8Array;
}

/**
 * The same light the filters of a still planet calculate, as finished RGBA pixels. Every step
 * rounds to 8 bits where the filters do, otherwise the edge of the shadow shifts visibly.
 */
export function* stillLightPixels(
  planet: ResolvedPlanet,
  size: number,
): Generator<undefined, StillLight> {
  const pixelCount = size * size;
  const unit = size / 896;
  const sun = new Uint8Array(pixelCount);
  const rim = new Uint8Array(pixelCount);
  const shine = new Uint8Array(pixelCount);
  yield* facing(planet, size, sun, rim, shine);

  const light = new Uint8Array(pixelCount * 4).fill(255);
  const air = new Uint8Array(pixelCount * 4).fill(255);
  for (const [channel, [amplitude, exponent, offset]] of DAYLIGHT.entries()) {
    const day = gamma(Number(amplitude), Number(exponent), Number(offset));
    const haze = gamma(
      planet.atmosphere.amplitude[channel] ?? 0,
      Number(HAZE_EXPONENTS[channel]),
      planet.atmosphere.offset[channel] ?? 0,
    );
    const soft = yield* blur(sun.map(through(day)), size, planet.lengths.lightBlur * unit);
    for (let i = 0; i < pixelCount; i++) {
      const value = soft[i] ?? 0;
      light[i * 4 + channel] = value;
      air[i * 4 + channel] = Math.round(((haze[rim[i] ?? 0] ?? 0) * value) / 255);
      if (i % 1024 === 1023) yield;
    }
  }

  const color = HIGHLIGHT.color.map((v) => Math.round(Number(v) * 255));
  const glint = new Uint8Array(pixelCount * 4);
  const soft = yield* blur(shine, size, planet.lengths.glintBlur * unit);
  for (let i = 0; i < pixelCount; i++) {
    glint.set(color, i * 4);
    glint[i * 4 + 3] = soft[i] ?? 0;
    if (i % 1024 === 1023) yield;
  }
  return { light, air, glint };
}

/** How much each pixel of the ball faces the sun, the rim, and the reflection of the sun. */
function* facing(
  planet: ResolvedPlanet,
  size: number,
  sun: Uint8Array,
  rim: Uint8Array,
  shine: Uint8Array,
): Generator<undefined, void> {
  const { near, radius, center } = planet.geometry;
  const [sunX = 0, sunY = 0, sunZ = 0, , sunOffset = 0] = numbers(planet.light.diffuse);
  const [shineX = 0, shineY = 0, shineZ = 0, , shineOffset = 0] = numbers(planet.light.specular);
  const lobe = gamma(Number(HIGHLIGHT.amplitude), Number(HIGHLIGHT.exponent), 0);
  const at = (i: number) => ((i + 0.5) * 896) / size;
  const across = Array.from({ length: size }, (_, i) => round(1 - (at(i) - near) / (2 * radius)));
  const away = Array.from({ length: size }, (_, i) => ((at(i) - center) / radius) ** 2);
  // Farther out nothing is seen and no blur reaches the ball; those pixels stay dark.
  const edge = 1 + (4 * Math.max(planet.lengths.lightBlur, planet.lengths.glintBlur)) / radius;
  const limit = (edge + (3 * 896) / size / radius) ** 2;
  for (let row = 0; row < size; row++) {
    const y = across[row] ?? 0;
    const down = away[row] ?? 0;
    for (let column = 0; column < size; column++) {
      const distance = down + (away[column] ?? 0);
      if (distance < limit) {
        const x = across[column] ?? 0;
        const z = depth(Math.sqrt(distance));
        const i = row * size + column;
        sun[i] = byte(x * sunX + y * sunY + z * sunZ + sunOffset);
        rim[i] = byte(1 - z);
        shine[i] = lobe[byte(x * shineX + y * shineY + z * shineZ + shineOffset)] ?? 0;
      }
      if (column % 32 === 31) yield;
    }
  }
}

const offsets = depthOffsets.map(Number);
const depths = offsets.map((r) => Math.round(255 * Math.sqrt(1 - r * r)));

/** The depth the gradient shows at a share of the radius, straight between its stops. */
function depth(share: number): number {
  const r = Math.min(1, share);
  let next = 1;
  while ((offsets[next] ?? 1) < r) next++;
  const from = offsets[next - 1] ?? 0;
  const to = offsets[next] ?? 1;
  const a = depths[next - 1] ?? 0;
  const b = depths[next] ?? 0;
  return Math.round(a + ((b - a) * (r - from)) / (to - from)) / 255;
}

/** A blur in both directions. Pixels beyond the edge repeat the last one. */
function* blur(
  source: Uint8Array,
  size: number,
  deviation: number,
): Generator<undefined, Uint8Array> {
  const reach = Math.max(1, Math.ceil(4 * deviation));
  const bell = Array.from({ length: reach + 1 }, (_, i) => Math.exp(-0.5 * (i / deviation) ** 2));
  const sum = bell.reduce((total, v) => total + 2 * v, -1);
  const weights = Float64Array.from(bell, (v) => v / sum);
  const sideways = yield* blurRows(source, size, weights);
  const both = yield* blurRows(sideways, size, weights);
  return Uint8Array.from(both, (value) => Math.floor(value + 1e-4));
}

/** Blurs along each row and turns rows into columns, so a second call blurs the other way. */
function* blurRows(
  source: ArrayLike<number>,
  size: number,
  weights: Float64Array,
): Generator<undefined, Float32Array> {
  const reach = weights.length - 1;
  const line = new Float32Array(size + 2 * reach);
  const result = new Float32Array(size * size);
  const middle = weights[0] ?? 0;
  for (let row = 0; row < size; row++) {
    const start = row * size;
    for (let i = 0; i < line.length; i++)
      line[i] = source[start + Math.min(size - 1, Math.max(0, i - reach))] ?? 0;
    // Where all pixels in reach are equal, the blur changes nothing.
    let equal = 0;
    let last = -1;
    for (let i = 0; i < 2 * reach; i++) {
      const next = line[i] ?? 0;
      equal = next === last ? equal + 1 : 1;
      last = next;
    }
    for (let column = 0; column < size; column++) {
      const next = line[column + 2 * reach] ?? 0;
      equal = next === last ? equal + 1 : 1;
      last = next;
      let value = next;
      if (equal <= 2 * reach) {
        const center = column + reach;
        value = middle * (line[center] ?? 0);
        for (let j = 1; j <= reach; j++)
          value += (weights[j] ?? 0) * ((line[center - j] ?? 0) + (line[center + j] ?? 0));
      }
      result[column * size + row] = value;
    }
    yield;
  }
  return result;
}

function gamma(amplitude: number, exponent: number, offset: number): Uint8Array {
  return Uint8Array.from({ length: 256 }, (_, i) =>
    byte(amplitude * (i / 255) ** exponent + offset),
  );
}

function through(table: Uint8Array): (value: number) => number {
  return (value) => table[value] ?? 0;
}

function numbers(matrix: string): number[] {
  return matrix.split(' ').map(Number);
}

function byte(value: number): number {
  return Math.floor(Math.min(1, Math.max(0, value)) * 255 + 1e-4);
}

function round(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 255) / 255;
}
