import { type PlanetDefinition, range } from './definition.ts';
import { type Element, element, FilterGraph } from './graph.ts';
import { highlightRegion, type Region } from './highlight-region.ts';
import { buildNormals } from './normals.ts';
import { adaptRenderer, type Renderer } from './renderer.ts';
import { resolvePlanet } from './resolve.ts';
import { serialize } from './serialize.ts';
import { soften } from './soften.ts';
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

const WHOLE: Region = { x: 0, y: 0, width: 896, height: 896 };
const FULL = { x: '0', y: '0', width: '896', height: '896', preserveAspectRatio: 'none' };

/** Pure frame serializer. Cache bakePlanet and bakePlanetSphere results in the caller.
 * Paths must resolve in the renderer. Keep the separate renderPlanetGlow image behind this.
 * One phase is one surface turn; weather makes two turns for an exact periodic loop.
 *
 * Three short filters instead of one long one: a renderer may keep every step of a filter until
 * its end, and the memory of the largest moment stays with each of its threads.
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
  const { radius } = resolved.geometry;
  const unit = size / 896;
  const tile = (href: string, offset: number) =>
    element('image', {
      href,
      x: String(448 - 4 * radius + (((offset + 0.5) % 1) - 0.5) * 4 * radius),
      y: String(448 - radius),
      width: String(8 * radius),
      height: String(2 * radius),
      preserveAspectRatio: 'none',
    });
  const map = element('feImage', { href: paths.map, ...FULL, result: 'map' });
  const project = (source: string, result: string) =>
    element('feDisplacementMap', {
      in: source,
      in2: 'map',
      scale: String(radius * 2.08),
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result,
    });
  const weather = [
    project('SourceGraphic', 'projectedWeather'),
    ...soften('projectedWeather', 'weather', 1.5, unit),
  ];

  // Smooth the projected texel edges before shading. The lower texture tier
  // has twice the texel pitch. Keep the limb, reflections, and weather sharp.
  const terrain = filter('terrain', WHOLE, [
    map,
    project('SourceGraphic', 'globe'),
    ...(size <= 32 ? [] : soften('globe', 'smoothGlobe', size <= 96 ? 4.4 : 2.2, unit)),
  ]);

  const graph = new FilterGraph();
  const clouds = add(graph, [map, ...weather]);
  const shadows = buildCloudShadow(graph, clouds, resolved);
  graph.add('feMerge', {}, 'screen', 'color', {}, [
    graph.mergeNode(shadows),
    graph.mergeNode(clouds),
  ]);

  // Clouds cover the reflection of the sun, so this part turns, too.
  const highlight = filter('highlight', highlightRegion(resolved, size), [
    map,
    project('SourceGraphic', 'ocean'),
    element('feImage', { href: '#sky', ...FULL, result: 'sky' }),
    project('sky', 'projectedWeather'),
    ...soften('projectedWeather', 'weather', 1.5, unit),
    element('feComposite', { in: 'ocean', in2: 'weather', operator: 'out', result: 'exposed' }),
    element('feImage', { href: paths.glint, ...FULL, result: 'glint' }),
    element('feComposite', { in: 'glint', in2: 'exposed', operator: 'in' }),
  ]);

  const still = (href: string, mode: string) =>
    element('image', { href, ...FULL, style: `mix-blend-mode:${mode}` });
  const root = element('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 896 896' }, [
    element('defs', {}, [
      ...buildNormals(resolved.geometry).definitions.filter((node) => node.kind === 'clipPath'),
      terrain,
      filter('weather', WHOLE, graph.primitives),
      element('g', { id: 'sky' }, [
        tile(paths.clouds, (2 * p) % 1),
        tile(paths.highClouds ?? paths.clouds, (3 * p) % 1),
      ]),
      highlight,
    ]),
    element('g', { 'clip-path': 'url(#disc)' }, [
      element('g', { filter: 'url(#terrain)' }, [tile(paths.surface, p)]),
      element('g', { filter: 'url(#weather)' }, [element('use', { href: '#sky' })]),
      element('g', { filter: 'url(#highlight)', style: 'mix-blend-mode:screen' }, [
        tile(paths.water, p),
      ]),
      still(paths.light, 'multiply'),
      still(paths.air, 'screen'),
    ]),
  ]);
  return serialize(adaptRenderer(root, renderer, size));
}

/** Adds the steps in order and returns the last one. */
function add(graph: FilterGraph, nodes: readonly Element[]) {
  let field = graph.source;
  for (const node of nodes)
    field = graph.add(node.kind, node.attributes, 'screen', 'color', {}, node.children);
  return field;
}

function filter(id: string, region: Region, steps: readonly Element[]): Element {
  return element(
    'filter',
    {
      id,
      x: String(region.x),
      y: String(region.y),
      width: String(region.width),
      height: String(region.height),
      filterUnits: 'userSpaceOnUse',
      'color-interpolation-filters': 'sRGB',
    },
    steps,
  );
}
