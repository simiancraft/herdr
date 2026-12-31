import { element, type FilterGraph } from './graph.ts';
import { motionAt, movingName, type PlanetMotion, translate } from './motion.ts';
import { oceanPalette, paletteTables } from './palettes.ts';
import { buildRelief } from './relief.ts';
import type { ResolvedPlanet } from './resolve.ts';

export function buildTerrain(
  graph: FilterGraph,
  resolved?: ResolvedPlanet,
  motion: PlanetMotion = motionAt(),
) {
  const palette = resolved?.palette ?? paletteTables(oceanPalette);
  const noise = graph.add(
    'feTurbulence',
    {
      type: 'fractalNoise',
      baseFrequency: resolved?.continentFrequency ?? '.0055',
      numOctaves: '8',
      seed: String(resolved?.seeds.continents ?? 17),
      result: 'noise',
    },
    'flat',
    'color',
  );
  const rock = graph.add(
    'feTurbulence',
    {
      type: 'fractalNoise',
      baseFrequency: resolved?.rockFrequency ?? '.056',
      numOctaves: '5',
      seed: String(resolved?.seeds.rock ?? 149),
      result: 'rock',
    },
    'flat',
    'color',
  );
  const elevationMix = graph.add(
    'feComposite',
    {
      operator: 'arithmetic',
      k2: resolved ? String(1 - resolved.rockMix) : '.876',
      k3: resolved ? String(resolved.rockMix) : '.124',
    },
    'flat',
    'color',
    { in: noise, in2: rock },
  );
  const heightBase = graph.add(
    'feColorMatrix',
    {
      values:
        resolved?.heightMatrix ?? '0 0 0 2.45 -.875 0 0 0 2.45 -.875 0 0 0 2.45 -.875 0 0 0 0 1',
      result: movingName('height', motion),
    },
    'flat',
    'scalar',
    { in: elevationMix },
  );
  const height = translate(graph, heightBase, 'height', 1, motion);
  const terrain = graph.add(
    'feComponentTransfer',
    { result: 'terrain' },
    'flat',
    'color',
    { in: height },
    [
      element('feFuncR', {
        type: 'table',
        tableValues: palette[0],
      }),
      element('feFuncG', {
        type: 'table',
        tableValues: palette[1],
      }),
      element('feFuncB', {
        type: 'table',
        tableValues: palette[2],
      }),
    ],
  );
  return { height, surface: buildRelief(graph, height, terrain, resolved) };
}
