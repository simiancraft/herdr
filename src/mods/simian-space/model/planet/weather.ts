import type { Field, FilterGraph } from './graph.ts';

export function buildWeather(graph: FilterGraph, surface: Field<'flat', 'color'>) {
  const wind = graph.add(
    'feTurbulence',
    {
      type: 'fractalNoise',
      baseFrequency: '.005 .007',
      numOctaves: '5',
      seed: '73',
      result: 'wind',
    },
    'flat',
    'offset',
  );
  const vapor = graph.add(
    'feTurbulence',
    {
      type: 'fractalNoise',
      baseFrequency: '.039 .095',
      numOctaves: '5',
      seed: '44',
      result: 'vapor',
    },
    'flat',
    'scalar',
  );
  const wisps = graph.add(
    'feDisplacementMap',
    { xChannelSelector: 'R', yChannelSelector: 'G', scale: '178', result: 'wisps' },
    'flat',
    'scalar',
    { in: vapor, in2: wind },
  );
  const pressure = graph.add(
    'feTurbulence',
    {
      type: 'fractalNoise',
      baseFrequency: '.006 .013',
      numOctaves: '6',
      seed: '5',
      result: 'pressure',
    },
    'flat',
    'scalar',
  );
  const fronts = graph.add(
    'feDisplacementMap',
    { scale: '190', xChannelSelector: 'B', yChannelSelector: 'R', result: 'fronts' },
    'flat',
    'scalar',
    { in: pressure, in2: wind },
  );
  const cloudDensity = graph.add(
    'feComposite',
    { operator: 'arithmetic', k2: '.56', k3: '.44' },
    'flat',
    'color',
    { in: fronts, in2: wisps },
  );
  const clouds = graph.add(
    'feColorMatrix',
    { values: '0 0 0 0 .99 0 0 0 0 1 0 0 0 0 1 0 0 0 7.4 -3.738', result: 'clouds' },
    'flat',
    'opacity',
    { in: cloudDensity },
  );
  const offsetClouds = graph.add('feOffset', { dx: '1.6', dy: '1.1' }, 'flat', 'color', {
    in: clouds,
  });
  const shadows = graph.add(
    'feColorMatrix',
    { values: '0 0 0 0 .01 0 0 0 0 .05 0 0 0 0 .1 0 0 0 .55 0', result: 'shadows' },
    'flat',
    'color',
    { in: offsetClouds },
  );
  const flat = graph.add('feMerge', { result: 'flat' }, 'flat', 'color', {}, [
    graph.mergeNode(surface),
    graph.mergeNode(shadows),
    graph.mergeNode(clouds),
  ]);
  return { clouds, flat };
}
