import { element, type Field, type FilterGraph } from './graph.ts';
import type { ResolvedPlanet } from './resolve.ts';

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
    [
      element('feFuncR', { type: 'gamma', amplitude: '.99', exponent: '.56', offset: '.01' }),
      element('feFuncG', { type: 'gamma', amplitude: '.98', exponent: '.53', offset: '.02' }),
      element('feFuncB', { type: 'gamma', amplitude: '.96', exponent: '.50', offset: '.04' }),
    ],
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
