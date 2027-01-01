import { element, type Field, type FilterGraph } from './graph.ts';
import type { ResolvedPlanet } from './resolve.ts';

/** Amplitude, exponent, and offset of daylight, for red, green, and blue. */
export const DAYLIGHT = [
  ['.99', '.56', '.01'],
  ['.98', '.53', '.02'],
  ['.96', '.50', '.04'],
] as const;

export function buildDaylight(
  graph: FilterGraph,
  reflective: Field<'screen', 'color'>,
  resolved?: ResolvedPlanet,
) {
  const sun = graph.add(
    'feColorMatrix',
    {
      values:
        resolved?.light.diffuse ??
        '1.52 .92 .46 0 -1.22 1.52 .92 .46 0 -1.22 1.52 .92 .46 0 -1.22 0 0 0 0 1',
      result: 'sun',
    },
    'screen',
    'color',
    { in: graph.source },
  );
  const light = graph.add(
    'feComponentTransfer',
    { result: 'light' },
    'screen',
    'color',
    { in: sun },
    DAYLIGHT.map(([amplitude, exponent, offset], i) =>
      element(`feFunc${'RGB'[i]}`, { type: 'gamma', amplitude, exponent, offset }),
    ),
  );
  const softLight = graph.add(
    'feGaussianBlur',
    { stdDeviation: resolved ? String(resolved.lengths.lightBlur) : '3.4', result: 'softLight' },
    'screen',
    'color',
    { in: light },
  );
  const lit = graph.add('feBlend', { mode: 'multiply', result: 'lit' }, 'screen', 'color', {
    in: softLight,
    in2: reflective,
  });
  return { softLight, lit };
}
