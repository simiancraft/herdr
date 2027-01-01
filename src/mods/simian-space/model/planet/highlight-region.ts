import { HIGHLIGHT } from './reflection.ts';
import type { ResolvedPlanet } from './resolve.ts';

export interface Region {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The part of the picture the sun's reflection can touch, and the part of the flat textures that
 * is projected into it. Nothing outside of it has to be drawn for the highlight.
 */
export function highlightRegion(planet: ResolvedPlanet, size: number): Region {
  const { radius, center } = planet.geometry;
  const [a = 0, b = 0, z = 0] = planet.light.specular.split(' ').map(Number);
  const x = -a / 2;
  const y = -b / 2;
  // Below this angle the highlight rounds to nothing.
  const reach = Math.acos(
    (1 / (255 * Number(HIGHLIGHT.amplitude))) ** (1 / Number(HIGHLIGHT.exponent)),
  );
  const latitude = Math.asin(Math.max(-1, Math.min(1, y)));
  const halfTurn = Math.sin(reach) / Math.cos(latitude);
  // Near a pole or behind the rim the patch has no simple outline.
  const simple = z > 0 && Math.abs(latitude) + reach < Math.PI / 2 && halfTurn < 1;
  if (!simple) return { x: 0, y: 0, width: 896, height: 896 };
  const longitude = Math.atan2(x, z);
  const width = Math.asin(halfTurn);
  const margin = 4 * planet.lengths.glintBlur + 3 * planet.scale;
  const flat = (angle: number) => (angle / Math.PI) * 2;
  const [left, right] = outline(
    [Math.asin(Math.max(-1, Math.min(1, x))) - reach, longitude - width],
    [Math.asin(Math.max(-1, Math.min(1, x))) + reach, longitude + width],
    flat,
  );
  const [top, bottom] = outline([latitude - reach], [latitude + reach], flat);
  const pixel = 896 / size;
  const start = (share: number) =>
    Math.max(0, Math.floor((center + share * radius - margin) / pixel) * pixel);
  const end = (share: number) =>
    Math.min(896, Math.ceil((center + share * radius + margin) / pixel) * pixel);
  return {
    x: start(left),
    y: start(top),
    width: end(right) - start(left),
    height: end(bottom) - start(top),
  };
}

/** Smallest and largest place on the ball and on its flat texture, as shares of the radius. */
function outline(
  from: readonly number[],
  to: readonly number[],
  flat: (angle: number) => number,
): readonly [number, number] {
  const onBall = (angle: number) => Math.sin(Math.max(-Math.PI / 2, Math.min(Math.PI / 2, angle)));
  const places = (angles: readonly number[]) => [onBall(angles[0] ?? 0), flat(angles.at(-1) ?? 0)];
  return [Math.min(...places(from)), Math.max(...places(to))];
}
