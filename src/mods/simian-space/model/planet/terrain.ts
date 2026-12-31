import { element, type FilterGraph } from './graph.ts';

export function buildTerrain(graph: FilterGraph) {
  const noise = graph.add(
    'feTurbulence',
    { type: 'fractalNoise', baseFrequency: '.0055', numOctaves: '8', seed: '17', result: 'noise' },
    'flat',
    'color',
  );
  const rock = graph.add(
    'feTurbulence',
    { type: 'fractalNoise', baseFrequency: '.056', numOctaves: '5', seed: '149', result: 'rock' },
    'flat',
    'color',
  );
  const elevationMix = graph.add(
    'feComposite',
    { operator: 'arithmetic', k2: '.876', k3: '.124' },
    'flat',
    'color',
    { in: noise, in2: rock },
  );
  const height = graph.add(
    'feColorMatrix',
    { values: '0 0 0 2.45 -.875 0 0 0 2.45 -.875 0 0 0 2.45 -.875 0 0 0 0 1', result: 'height' },
    'flat',
    'scalar',
    { in: elevationMix },
  );
  const terrain = graph.add(
    'feComponentTransfer',
    { result: 'terrain' },
    'flat',
    'color',
    { in: height },
    [
      element('feFuncR', {
        type: 'table',
        tableValues:
          '0.008 0.012 0.012 0.012 0.016 0.02 0.024 0.027 0.027 0.027 0.031 0.035 0.035 0.039 0.043 0.043 0.063 0.078 0.439 0.251 0.176 0.184 0.243 0.314 0.365 0.451 0.514 0.596 0.671 0.718 0.741 0.675 0.62 0.573 0.592 0.612 0.616 0.639 0.71 0.835 0.965',
      }),
      element('feFuncG', {
        type: 'table',
        tableValues:
          '0.067 0.075 0.082 0.094 0.098 0.106 0.118 0.129 0.137 0.145 0.157 0.165 0.173 0.18 0.196 0.212 0.278 0.408 0.467 0.306 0.259 0.267 0.314 0.349 0.376 0.404 0.459 0.506 0.573 0.612 0.663 0.592 0.545 0.51 0.537 0.561 0.576 0.612 0.706 0.855 0.984',
      }),
      element('feFuncB', {
        type: 'table',
        tableValues:
          '0.153 0.165 0.184 0.2 0.216 0.243 0.267 0.282 0.298 0.314 0.329 0.349 0.369 0.38 0.388 0.404 0.439 0.506 0.318 0.2 0.157 0.176 0.2 0.208 0.231 0.251 0.286 0.345 0.416 0.463 0.514 0.498 0.463 0.408 0.439 0.475 0.522 0.569 0.686 0.851 1',
      }),
    ],
  );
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
    { dx: '1.2', dy: '.75', result: 'nearby' },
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
  return { height, surface };
}
