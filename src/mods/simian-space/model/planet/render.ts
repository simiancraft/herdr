import { buildAtmosphere } from './atmosphere.ts';
import { buildDaylight } from './daylight.ts';
import { element, FilterGraph } from './graph.ts';
import { buildNormals } from './normals.ts';
import { pelagosGeometry } from './profile.ts';
import { buildProjection } from './projection.ts';
import { buildReflection } from './reflection.ts';
import { adaptRenderer, type Renderer } from './renderer.ts';
import { serialize } from './serialize.ts';
import { buildTerrain } from './terrain.ts';
import { buildWeather } from './weather.ts';

interface PlanetOptions {
  readonly profile?: 'pelagos-v1';
  readonly renderer?: Renderer;
  readonly pixelSize?: number;
  readonly idPrefix?: string;
  readonly title?: string;
}

/** The parity profile deliberately keeps its independently rounded constants. */
export function renderPlanet(options: PlanetOptions = {}): string {
  if (options.profile !== undefined && options.profile !== 'pelagos-v1')
    throw new Error('Unknown planet profile');
  const graph = new FilterGraph();
  const { height, surface } = buildTerrain(graph);
  const { clouds, flat } = buildWeather(graph, surface);
  const { uv, globe } = buildProjection(graph, flat);
  const reflective = buildReflection(graph, height, clouds, uv, globe);
  const { softLight, lit } = buildDaylight(graph, reflective);
  buildAtmosphere(graph, softLight, lit);
  const normals = buildNormals();
  const root = element(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: String(pelagosGeometry.size),
      height: String(pelagosGeometry.size),
      viewBox: `0 0 ${pelagosGeometry.size} ${pelagosGeometry.size}`,
      role: 'img',
      'aria-labelledby': 'title desc',
    },
    [
      element('title', { id: 'title' }, [], options.title ?? 'Pelagos, a procedural ocean planet'),
      element(
        'desc',
        { id: 'desc' },
        [],
        'Clouds over continents and deep blue water, illuminated from the upper left. All textures, projection and lighting are SVG filters.',
      ),
      element('defs', {}, [
        ...normals.definitions,
        element(
          'filter',
          {
            id: 'planet',
            filterUnits: 'userSpaceOnUse',
            x: '0',
            y: '0',
            width: String(pelagosGeometry.size),
            height: String(pelagosGeometry.size),
            'color-interpolation-filters': 'sRGB',
          },
          graph.primitives,
        ),
      ]),
      normals.content,
    ],
  );
  return serialize(
    adaptRenderer(root, options.renderer ?? 'plain', options.pixelSize ?? pelagosGeometry.size),
    options.idPrefix,
  );
}
