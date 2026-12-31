import type { RGB } from './definition.ts';

/** Encoded normals have R=(1-x)/2, G=(1-y)/2, and B=z. */
export function resolveLighting(vector: RGB, scale: number) {
  const length = Math.hypot(...vector);
  if (
    vector.length !== 3 ||
    !vector.every(Number.isFinite) ||
    !Number.isFinite(length) ||
    length < 1e-9
  )
    throw new RangeError('Expected a nonzero finite light vector');
  const [x, y, z] = [vector[0] / length, vector[1] / length, vector[2] / length];
  const row = (a: number, b: number, c: number) => [-2 * a, -2 * b, c, 0, a + b];
  const diffuse = row(x, y, z);
  const half = Math.hypot(x, y, z + 1);
  return {
    diffuse: [...diffuse, ...diffuse, ...diffuse, 0, 0, 0, 0, 1].join(' '),
    specular: half < 1e-9 ? '0 0 0 0 0' : row(x / half, y / half, (z + 1) / half).join(' '),
    relief: { dx: String(-x * 1.6 * scale), dy: String(-y * 1.6 * scale) },
    shadow: { dx: String(-x * 2.2 * scale), dy: String(-y * 2.2 * scale) },
  };
}
