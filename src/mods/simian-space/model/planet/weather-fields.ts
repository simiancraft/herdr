import type { FilterGraph } from './graph.ts';
import { movingName, type PlanetMotion, translate } from './motion.ts';
import type { ResolvedPlanet } from './resolve.ts';

export function weatherFields(graph: FilterGraph, motion: PlanetMotion, resolved?: ResolvedPlanet) {
  const windBase = graph.add(
    'feTurbulence',
    {
      type: 'fractalNoise',
      baseFrequency: resolved?.frequencies.wind ?? '.005 .007',
      numOctaves: '5',
      seed: String(resolved?.seeds.wind ?? 73),
      result: movingName('wind', motion),
    },
    'flat',
    'offset',
  );
  const wind = translate(graph, windBase, 'wind', 0.85, motion, -0.05);
  const vaporBase = graph.add(
    'feTurbulence',
    {
      type: 'fractalNoise',
      baseFrequency: resolved?.frequencies.vapor ?? '.039 .095',
      numOctaves: '5',
      seed: String(resolved?.seeds.vapor ?? 44),
      result: movingName('vapor', motion),
    },
    'flat',
    'scalar',
  );
  const vapor = translate(graph, vaporBase, 'vapor', 1.08, motion, 0.12);
  const wispsBase = graph.add(
    'feDisplacementMap',
    {
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      scale: String(resolved?.lengths.wisps ?? 178),
      result: movingName('wisps', motion),
    },
    'flat',
    'scalar',
    { in: vapor, in2: wind },
  );
  const wisps = translate(graph, wispsBase, 'wisps', 0.07, motion, 0.12);
  const pressureBase = graph.add(
    'feTurbulence',
    {
      type: 'fractalNoise',
      baseFrequency: resolved?.frequencies.pressure ?? '.006 .013',
      numOctaves: '6',
      seed: String(resolved?.seeds.pressure ?? 5),
      result: movingName('pressure', motion),
    },
    'flat',
    'scalar',
  );
  const pressure = translate(graph, pressureBase, 'pressure', 1.03, motion, 0.08);
  const fronts = graph.add(
    'feDisplacementMap',
    {
      scale: String(resolved?.lengths.fronts ?? 190),
      xChannelSelector: 'B',
      yChannelSelector: 'R',
      result: 'fronts',
    },
    'flat',
    'scalar',
    { in: pressure, in2: wind },
  );
  return { fronts, wisps };
}
