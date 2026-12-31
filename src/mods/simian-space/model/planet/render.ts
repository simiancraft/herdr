import { buildAtmosphere } from './atmosphere.ts';
import { buildDaylight } from './daylight.ts';
import type { PlanetDefinition } from './definition.ts';
import { element, FilterGraph } from './graph.ts';
import { motionAt } from './motion.ts';
import { buildNormals } from './normals.ts';
import { pelagosGeometry } from './profile.ts';
import { buildProjection } from './projection.ts';
import { buildReflection } from './reflection.ts';
import { adaptRenderer, type Renderer } from './renderer.ts';
import { resolvePlanet } from './resolve.ts';
import { serialize } from './serialize.ts';
import { buildTerrain } from './terrain.ts';
import { buildWeather } from './weather.ts';

interface PlanetOptions {
  readonly profile?: 'pelagos-v1';
  readonly definition?: PlanetDefinition;
  /** Finite weather study: 0..60 seconds. Omit for the exact static string. */
  readonly time?: number;
  /** Keep continents fixed during the finite procedural weather study. */
  readonly holdSurface?: boolean;
  readonly renderer?: Renderer;
  readonly pixelSize?: number;
  readonly idPrefix?: string;
  readonly title?: string;
}

/** The parity profile deliberately keeps its independently rounded constants. */
export function renderPlanet(options: PlanetOptions = {}): string {
  if (options.profile !== undefined && options.profile !== 'pelagos-v1')
    throw new Error('Unknown planet profile');
  if (options.definition && options.profile) throw new Error('Choose a definition or a profile');
  const resolved = options.definition ? resolvePlanet(options.definition) : undefined;
  const geometry = resolved?.geometry ?? pelagosGeometry;
  const motion = motionAt(options.time, resolved?.scale);
  const graph = new FilterGraph();
  const { height, surface } = buildTerrain(
    graph,
    resolved,
    options.holdSurface ? motionAt() : motion,
  );
  const { clouds, flat } = buildWeather(graph, surface, resolved, motion);
  const { uv, globe } = buildProjection(graph, flat, resolved);
  const reflective = buildReflection(graph, height, clouds, uv, globe, resolved);
  const { softLight, lit } = buildDaylight(graph, reflective, resolved);
  buildAtmosphere(graph, softLight, lit, resolved);
  const normals = buildNormals(geometry);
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
      element(
        'title',
        { id: 'title' },
        [],
        options.title ?? resolved?.name ?? 'Pelagos, a procedural ocean planet',
      ),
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
            x: String(-motion.padding),
            y: String(-motion.padding),
            width: String(geometry.size + 2 * motion.padding),
            height: String(geometry.size + 2 * motion.padding),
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
