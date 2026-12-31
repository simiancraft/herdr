import type { ChannelUse, Field, FilterGraph, Space } from './graph.ts';
import { motionAt, movingName, type PlanetMotion, translate } from './motion.ts';
import type { ResolvedPlanet } from './resolve.ts';
import { weatherFields } from './weather-fields.ts';

export function buildWeather(
  graph: FilterGraph,
  surface: Field<'flat', 'color'>,
  resolved?: ResolvedPlanet,
  motion: PlanetMotion = motionAt(),
) {
  const { fronts, wisps } = weatherFields(graph, motion, resolved);
  const cloudDensity = graph.add(
    'feComposite',
    { operator: 'arithmetic', k2: '.56', k3: '.44' },
    'flat',
    'color',
    { in: fronts, in2: wisps },
  );
  const cloudsBase = graph.add(
    'feColorMatrix',
    {
      values: resolved
        ? `0 0 0 0 .99 0 0 0 0 1 0 0 0 0 1 0 0 0 ${resolved.cloud.gain} ${resolved.cloud.bias}`
        : '0 0 0 0 .99 0 0 0 0 1 0 0 0 0 1 0 0 0 7.4 -3.738',
      result: movingName('clouds', motion),
    },
    'flat',
    'opacity',
    { in: cloudDensity },
  );
  // Coverage retains its slot and identity; its inputs already carry the full drift.
  const clouds = translate(graph, cloudsBase, 'clouds', 0, motion, 0.08);
  const shadows = buildCloudShadow(graph, clouds, resolved);
  const flat = graph.add('feMerge', { result: 'flat' }, 'flat', 'color', {}, [
    graph.mergeNode(surface),
    graph.mergeNode(shadows),
    graph.mergeNode(clouds),
  ]);
  return { clouds, flat };
}

/** Shadow colour and light offset are shared by flat and projected cloud consumers. */
export function buildCloudShadow<S extends Space, C extends ChannelUse>(
  graph: FilterGraph,
  clouds: Field<S, C>,
  resolved?: ResolvedPlanet,
) {
  const offsetClouds = graph.add(
    'feOffset',
    resolved?.light.shadow ?? { dx: '1.6', dy: '1.1' },
    clouds.space,
    'color',
    {
      in: clouds,
    },
  );
  const shadows = graph.add(
    'feColorMatrix',
    { values: '0 0 0 0 .01 0 0 0 0 .05 0 0 0 0 .1 0 0 0 .55 0', result: 'shadows' },
    clouds.space,
    'color',
    { in: offsetClouds },
  );
  return shadows;
}
