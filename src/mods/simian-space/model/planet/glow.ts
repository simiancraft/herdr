import type { PlanetDefinition } from './definition.ts';
import { element } from './graph.ts';
import { adaptRenderer, type Renderer } from './renderer.ts';
import { resolvePlanet } from './resolve.ts';
import { serialize } from './serialize.ts';

/** Cache and stack behind the disc at identical bounds. Never put this in a frame SVG. */
export function renderPlanetGlow(
  definition: PlanetDefinition,
  pixelSize: number,
  renderer: Renderer = 'plain',
  idPrefix = 'glow-',
): string {
  const { geometry, atmosphere } = resolvePlanet(definition);
  const outer = Math.min(448, (geometry.radius * 448) / 416);
  const edge = geometry.radius / outer;
  const rgb = `rgb(${atmosphere.color.map((v) => Math.round(v * 255)).join(',')})`;
  const stop = (offset: number, opacity: number) =>
    element('stop', {
      offset: String(offset),
      'stop-color': rgb,
      'stop-opacity': String(opacity * atmosphere.strength),
    });
  const root = element('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 896 896' }, [
    element('defs', {}, [
      element('radialGradient', { id: 'halo' }, [
        stop(0, 0),
        stop(edge * 0.98, 0),
        stop(edge, 0.65),
        stop(edge + (1 - edge) * 0.25, 0.24),
        stop(edge + (1 - edge) * 0.6, 0.045),
        stop(1, 0),
      ]),
    ]),
    element('circle', { cx: '448', cy: '448', r: String(outer), fill: 'url(#halo)' }),
  ]);
  return serialize(adaptRenderer(root, renderer, pixelSize), idPrefix);
}
