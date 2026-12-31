import { fbm3 } from '../body/noise.ts';

/** Pure whole-sphere elevation before palette lookup and flat-space relief. */
export function terrainElevation(
  x: number,
  y: number,
  z: number,
  frequency: number,
  continentSeed: number,
  rockSeed: number,
  rockMix: number,
  seaLevel: number,
): number {
  const continent = fbm3(x * frequency, y * frequency, z * frequency, continentSeed, 8);
  const rock = fbm3(x * 35, y * 35, z * 35, rockSeed, 5);
  return Math.max(
    0,
    Math.min(1, 2.45 * (continent * (1 - rockMix) + rock * rockMix) - 0.375 - seaLevel),
  );
}
