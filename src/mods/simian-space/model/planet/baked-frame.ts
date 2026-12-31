import { type PlanetDefinition, range } from './definition.ts';
import { element } from './graph.ts';
import { adaptRenderer, type Renderer } from './renderer.ts';
import { resolvePlanet } from './resolve.ts';
import { serialize } from './serialize.ts';

interface PlanetPaths {
  readonly surface: string;
  readonly water: string;
  readonly clouds: string;
  readonly highClouds?: string;
  readonly map: string;
  readonly light: string;
  readonly air: string;
  readonly glint: string;
}

/** Pure frame serializer. Cache bakePlanet and bakePlanetSphere results in the caller.
 * Paths must resolve in the renderer. Keep the separate renderPlanetGlow image behind this.
 * One phase is one surface turn; weather makes two turns for an exact periodic loop.
 */
export function framePlanet(
  definition: PlanetDefinition,
  phase: number,
  size: number,
  paths: PlanetPaths,
  renderer: Renderer = 'plain',
): string {
  range(phase, 0, 1, 'Phase');
  const p = phase === 1 ? 0 : phase;
  const { geometry, light } = resolvePlanet(definition);
  const radius = geometry.radius;
  const image = (href: string) => element('image', { href, width: '896', height: '896' });
  const tile = (id: string, href: string, offset: number) =>
    element(
      'g',
      { id },
      [-1, 0, 1].map((copy) =>
        element('image', {
          href,
          x: String(448 - 2 * radius + (copy + offset) * 4 * radius),
          y: String(448 - radius),
          width: String(4 * radius),
          height: String(2 * radius),
          preserveAspectRatio: 'none',
        }),
      ),
    );
  const input = (href: string, result: string) =>
    element('feImage', {
      href,
      x: '0',
      y: '0',
      width: '896',
      height: '896',
      result,
      preserveAspectRatio: 'none',
    });
  const project = (source: string, result: string) =>
    element('feDisplacementMap', {
      in: source,
      in2: 'map',
      scale: String(radius * 2.08),
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result,
    });
  const nodes = [
    input(paths.map, 'map'),
    input('#surface', 'surface'),
    project('surface', 'globe'),
    input('#clouds', 'clouds'),
    project('clouds', 'lowWeather'),
    input('#high-clouds', 'highClouds'),
    project('highClouds', 'highWeather'),
    element(
      'feMerge',
      { result: 'combinedWeather' },
      ['lowWeather', 'highWeather'].map((name) => element('feMergeNode', { in: name })),
    ),
    element('feGaussianBlur', { in: 'combinedWeather', stdDeviation: '1.5', result: 'weather' }),
    element('feOffset', { in: 'weather', ...light.shadow, result: 'offset' }),
    element('feColorMatrix', {
      in: 'offset',
      values: '0 0 0 0 .01 0 0 0 0 .05 0 0 0 0 .1 0 0 0 .55 0',
      result: 'shadow',
    }),
    element(
      'feMerge',
      { result: 'composite' },
      ['globe', 'shadow', 'weather'].map((name) => element('feMergeNode', { in: name })),
    ),
    input('#water', 'water'),
    project('water', 'ocean'),
    element('feComposite', { in: 'ocean', in2: 'weather', operator: 'out', result: 'exposed' }),
    input(paths.glint, 'glint'),
    element('feComposite', { in: 'glint', in2: 'exposed', operator: 'in', result: 'reflection' }),
    element('feBlend', {
      in: 'reflection',
      in2: 'composite',
      mode: 'screen',
      result: 'reflective',
    }),
    input(paths.light, 'light'),
    element('feBlend', { in: 'light', in2: 'reflective', mode: 'multiply', result: 'lit' }),
    input(paths.air, 'air'),
    element('feBlend', { in: 'lit', in2: 'air', mode: 'screen' }),
    element(
      'feComponentTransfer',
      {},
      ['R', 'G', 'B'].map((channel) =>
        element(`feFunc${channel}`, {
          type: 'gamma',
          amplitude: '1',
          exponent: '.72',
          offset: '0',
        }),
      ),
    ),
  ];
  const root = element('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 896 896' }, [
    element('defs', {}, [
      tile('surface', paths.surface, p),
      tile('water', paths.water, p),
      tile('clouds', paths.clouds, (2 * p) % 1),
      tile('high-clouds', paths.highClouds ?? paths.clouds, (3 * p) % 1),
      element('clipPath', { id: 'disc' }, [
        element('circle', { cx: '448', cy: '448', r: String(radius) }),
      ]),
      element(
        'filter',
        {
          id: 'sphere',
          x: '0',
          y: '0',
          width: '896',
          height: '896',
          filterUnits: 'userSpaceOnUse',
          'color-interpolation-filters': 'sRGB',
        },
        nodes,
      ),
    ]),
    element('g', { 'clip-path': 'url(#disc)' }, [
      element('g', { filter: 'url(#sphere)' }, [image(paths.surface)]),
    ]),
  ]);
  return serialize(adaptRenderer(root, renderer, size));
}
