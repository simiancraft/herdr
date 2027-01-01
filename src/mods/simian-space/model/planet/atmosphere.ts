import { element, type Field, type FilterGraph } from './graph.ts';
import type { ResolvedPlanet } from './resolve.ts';

/** How fast the haze falls off from the rim, for red, green, and blue. */
export const HAZE_EXPONENTS = ['5.5', '3.8', '2.2'] as const;

export function buildAtmosphere(
  graph: FilterGraph,
  softLight: Field<'screen', 'color'>,
  lit: Field<'screen', 'color'>,
  resolved?: ResolvedPlanet,
) {
  const limbFactor = graph.add(
    'feColorMatrix',
    { values: '0 0 -1 0 1 0 0 -1 0 1 0 0 -1 0 1 0 0 0 0 1' },
    'screen',
    'color',
    { in: graph.source },
  );
  const haze = graph.add('feComponentTransfer', {}, 'screen', 'color', { in: limbFactor }, [
    element('feFuncR', {
      type: 'gamma',
      amplitude: resolved ? String(resolved.atmosphere.amplitude[0]) : '.63',
      exponent: HAZE_EXPONENTS[0],
      offset: resolved ? String(resolved.atmosphere.offset[0]) : '.018',
    }),
    element('feFuncG', {
      type: 'gamma',
      amplitude: resolved ? String(resolved.atmosphere.amplitude[1]) : '.98',
      exponent: HAZE_EXPONENTS[1],
      offset: resolved ? String(resolved.atmosphere.offset[1]) : '.05',
    }),
    element('feFuncB', {
      type: 'gamma',
      amplitude: resolved ? String(resolved.atmosphere.amplitude[2]) : '1.2',
      exponent: HAZE_EXPONENTS[2],
      offset: resolved ? String(resolved.atmosphere.offset[2]) : '.135',
    }),
  ]);
  const air = graph.add('feBlend', { mode: 'multiply', result: 'air' }, 'screen', 'color', {
    in2: softLight,
    in: haze,
  });
  const finalColor = graph.add('feBlend', { mode: 'screen' }, 'screen', 'color', {
    in: lit,
    in2: air,
  });
  return finalColor;
}
