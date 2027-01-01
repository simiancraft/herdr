/** The sizes a planet's picture is made in, and how wide the texture on each of them is. */

import type { SvgPlanetSizePx } from './svg-planet-adapter.ts';

const TEXTURE_WIDTH: Readonly<Record<SvgPlanetSizePx, number>> = {
  32: 128,
  96: 128,
  256: 256,
  512: 512,
};

/** The largest size that is not larger than asked for; between 32 and 96 the larger one. */
export function pictureSize(asked: number): SvgPlanetSizePx {
  if (asked <= 32) return 32;
  if (asked >= 512) return 512;
  return asked >= 256 ? 256 : 96;
}

/** The size shown while the wanted one is not made yet. */
export function smallerPicture(size: SvgPlanetSizePx): SvgPlanetSizePx {
  return size === 512 ? 256 : size === 256 ? 96 : 32;
}

/**
 * How many pixels wide the host draws a turning picture; the file names half of it, and the host
 * doubles that. The largest planet is drawn 320 px wide and scaled up, which leaves its edge a
 * little uneven. At 640 px the edge is clean and the land looks much the same, for the texture has
 * no more to show; but a picture then has four times the pixels, in every thread that draws it.
 */
export function turningWidth(size: SvgPlanetSizePx): number {
  return Math.min(size, 320);
}

export function textureWidth(size: SvgPlanetSizePx): number {
  return TEXTURE_WIDTH[size];
}
