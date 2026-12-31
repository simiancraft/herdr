import { buildAtmosphere } from './atmosphere.ts';
import { buildDaylight } from './daylight.ts';
import { type PlanetDefinition, range } from './definition.ts';
import { element, FilterGraph } from './graph.ts';
import { buildNormals } from './normals.ts';
import { buildScreenReflection } from './reflection.ts';
import { adaptRenderer, type Renderer } from './renderer.ts';
import { resolvePlanet } from './resolve.ts';
import { serialize } from './serialize.ts';
import { buildCloudShadow } from './weather.ts';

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
  const resolved = resolvePlanet(definition);
  const { geometry } = resolved;
  const radius = geometry.radius;
  const tile = (id: string, href: string, offset: number) =>
    element('g', { id }, [
      element('image', {
        href,
        x: String(448 - 4 * radius + (((offset + 0.5) % 1) - 0.5) * 4 * radius),
        y: String(448 - radius),
        width: String(8 * radius),
        height: String(2 * radius),
        preserveAspectRatio: 'none',
      }),
    ]);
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
    // Smooth the projected texel edges before shading. The lower texture tier
    // has twice the texel pitch. Keep the limb, reflections, and weather sharp.
    project('surface', size <= 32 ? 'globe' : 'projectedTerrain'),
    ...(size <= 32
      ? []
      : [
          element('feGaussianBlur', {
            in: 'projectedTerrain',
            stdDeviation: size <= 96 ? '4.4' : '2.2',
            result: 'globe',
          }),
        ]),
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
    element(
      'feMerge',
      { result: 'composite' },
      ['globe', 'shadows', 'weather'].map((name) => element('feMergeNode', { in: name })),
    ),
    input('#water', 'water'),
    project('water', 'ocean'),
    element('feComposite', { in: 'ocean', in2: 'weather', operator: 'out', result: 'exposed' }),
  ];
  const graph = new FilterGraph();
  let globe = graph.source;
  for (const node of nodes.slice(0, -1)) {
    const field = graph.add(node.kind, node.attributes, 'screen', 'color', {}, node.children);
    if (node.attributes.result === 'composite') globe = field;
    if (node.attributes.result === 'weather') buildCloudShadow(graph, field, resolved);
  }
  const water = graph.add(
    'feComposite',
    { in: 'ocean', in2: 'weather', operator: 'out', result: 'exposed' },
    'screen',
    'opacity',
  );
  const reflective = buildScreenReflection(graph, water, globe, resolved);
  const { softLight, lit } = buildDaylight(graph, reflective, resolved);
  buildAtmosphere(graph, softLight, lit, resolved);
  const normals = buildNormals(geometry);
  const root = element('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 896 896' }, [
    element('defs', {}, [
      tile('surface', paths.surface, p),
      tile('water', paths.water, p),
      tile('clouds', paths.clouds, (2 * p) % 1),
      tile('high-clouds', paths.highClouds ?? paths.clouds, (3 * p) % 1),
      ...normals.definitions,
      element(
        'filter',
        {
          id: 'planet',
          x: '0',
          y: '0',
          width: '896',
          height: '896',
          filterUnits: 'userSpaceOnUse',
          'color-interpolation-filters': 'sRGB',
        },
        graph.primitives,
      ),
    ]),
    normals.content,
  ]);
  return serialize(adaptRenderer(root, renderer, size));
}
