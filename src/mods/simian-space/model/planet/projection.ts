import { element, type Field, type FilterGraph } from './graph.ts';
import { pelagosGeometry, warpTable } from './profile.ts';
import type { ResolvedPlanet } from './resolve.ts';

export function buildProjection(
  graph: FilterGraph,
  flat: Field<'flat', 'color'>,
  resolved?: ResolvedPlanet,
) {
  const warpBlue = graph.add('feComponentTransfer', {}, 'screen', 'color', { in: graph.source }, [
    element('feFuncB', {
      type: 'table',
      tableValues: resolved?.warp ?? warpTable(),
    }),
  ]);
  const warp = graph.add(
    'feColorMatrix',
    { values: '0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 1', result: 'warp' },
    'screen',
    'scalar',
    { in: warpBlue },
  );
  const uv = graph.add(
    'feComposite',
    { operator: 'arithmetic', k1: '1', k2: '0', k3: '-.5', k4: '.5', result: 'uv' },
    'screen',
    'offset',
    { in: graph.source, in2: warp },
  );
  const projected = project(graph, flat, uv, 'projected', resolved?.geometry);
  const globe = graph.add(
    'feGaussianBlur',
    {
      stdDeviation: resolved ? String(resolved.lengths.globeBlur) : '.62',
      result: 'globe',
    },
    'screen',
    'color',
    { in: projected },
  );
  return { uv, globe };
}

export function project<C extends 'color' | 'opacity'>(
  graph: FilterGraph,
  source: Field<'flat', C>,
  offsets: Field<'screen', 'offset'>,
  result: string,
  geometry: ResolvedPlanet['geometry'] = pelagosGeometry,
): Field<'screen', C> {
  return graph.add(
    'feDisplacementMap',
    {
      scale: String(geometry.projectionScale),
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result,
    },
    'screen',
    source.channels,
    { in: source, in2: offsets },
  );
}
