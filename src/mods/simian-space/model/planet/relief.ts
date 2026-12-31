import { element, type Field, type FilterGraph } from './graph.ts';
import type { ResolvedPlanet } from './resolve.ts';

export function buildRelief(
  graph: FilterGraph,
  height: Field<'flat', 'scalar'>,
  terrain: Field<'flat', 'color'>,
  resolved?: ResolvedPlanet,
) {
  const hills = graph.add(
    'feComponentTransfer',
    { result: 'hills' },
    'flat',
    'scalar',
    { in: height },
    [
      element('feFuncR', { type: 'table', tableValues: '0 0 0 0 0 .08 .24 .41 .58 .74 .9' }),
      element('feFuncG', { type: 'table', tableValues: '0 0 0 0 0 .08 .24 .41 .58 .74 .9' }),
      element('feFuncB', { type: 'table', tableValues: '0 0 0 0 0 .08 .24 .41 .58 .74 .9' }),
    ],
  );
  const nearby = graph.add(
    'feOffset',
    { ...(resolved?.light.relief ?? { dx: '1.2', dy: '.75' }), result: 'nearby' },
    'flat',
    'scalar',
    { in: hills },
  );
  const slopeDifference = graph.add(
    'feComposite',
    { operator: 'arithmetic', k2: '1.8', k3: '-1.8', k4: '.5' },
    'flat',
    'color',
    { in: hills, in2: nearby },
  );
  const relief = graph.add(
    'feColorMatrix',
    { values: '1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1', result: 'relief' },
    'flat',
    'scalar',
    { in: slopeDifference },
  );
  const surface = graph.add(
    'feComposite',
    { operator: 'arithmetic', k1: '1.5', k2: '.25', result: 'surface' },
    'flat',
    'color',
    { in: terrain, in2: relief },
  );
  return surface;
}
