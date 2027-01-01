import { element, type Field, type FilterGraph } from './graph.ts';
import { project } from './projection.ts';
import type { ResolvedPlanet } from './resolve.ts';

/** Colour and sharpness of the sun's reflection on water. */
export const HIGHLIGHT = {
  color: ['.95', '.94', '.88'],
  amplitude: '.52',
  exponent: '51',
} as const;

export function buildReflection(
  graph: FilterGraph,
  height: Field<'flat', 'scalar'>,
  clouds: Field<'flat', 'opacity'>,
  uv: Field<'screen', 'offset'>,
  globe: Field<'screen', 'color'>,
  resolved?: ResolvedPlanet,
) {
  const ocean = graph.add(
    'feColorMatrix',
    { values: '0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 -48 0 0 0 21', result: 'ocean' },
    'flat',
    'opacity',
    { in: height },
  );
  const exposedWater = graph.add('feComposite', { operator: 'out' }, 'flat', 'opacity', {
    in: ocean,
    in2: clouds,
  });
  const water = project(graph, exposedWater, uv, 'water', resolved?.geometry);
  return buildScreenReflection(graph, water, globe, resolved);
}

/** Shared screen stage; callers supply already projected exposed water. */
function buildScreenReflection(
  graph: FilterGraph,
  water: Field<'screen', 'opacity'>,
  globe: Field<'screen', 'color'>,
  resolved?: ResolvedPlanet,
) {
  const halfwayCosine = graph.add(
    'feColorMatrix',
    {
      values: resolved
        ? `${HIGHLIGHT.color.map((v) => `0 0 0 0 ${v}`).join(' ')} ${resolved.light.specular}`
        : '0 0 0 0 .95 0 0 0 0 .94 0 0 0 0 .88 .89 .538 .855 0 -.714',
    },
    'screen',
    'color',
    { in: graph.source },
  );
  const specularLobe = graph.add(
    'feComponentTransfer',
    {},
    'screen',
    'color',
    { in: halfwayCosine },
    [
      element('feFuncA', {
        type: 'gamma',
        amplitude: HIGHLIGHT.amplitude,
        exponent: HIGHLIGHT.exponent,
        offset: '0',
      }),
    ],
  );
  const softLobe = graph.add(
    'feGaussianBlur',
    { stdDeviation: resolved ? String(resolved.lengths.glintBlur) : '3.25' },
    'screen',
    'color',
    {
      in: specularLobe,
    },
  );
  const maskedGlint = graph.add('feComposite', { operator: 'in' }, 'screen', 'color', {
    in2: water,
    in: softLobe,
  });
  const reflective = graph.add(
    'feBlend',
    { mode: 'screen', result: 'reflective' },
    'screen',
    'color',
    { in2: globe, in: maskedGlint },
  );
  return reflective;
}
