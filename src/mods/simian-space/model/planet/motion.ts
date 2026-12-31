import { range } from './definition.ts';
import type { ChannelUse, Field, FilterGraph } from './graph.ts';

/** A finite 60-second study, not a loop or a true rotating globe. Units are seconds. */
export function motionAt(time = 0, scale = 1) {
  range(time, 0, 60, 'Weather time');
  return { distance: time * 1.5 * scale, padding: time === 0 ? 0 : 224 * scale };
}
export type PlanetMotion = ReturnType<typeof motionAt>;

export function movingName(name: string, motion: PlanetMotion): string {
  return motion.distance === 0 ? name : `${name}Base`;
}

/** Slots preserve downstream names. Wisps add 0.07 to the vapor field's 1.08 rate. */
export function translate<C extends ChannelUse>(
  graph: FilterGraph,
  field: Field<'flat', C>,
  name: string,
  rate: number,
  motion: PlanetMotion,
  vertical = 0.08,
): Field<'flat', C> {
  if (motion.distance === 0) return field;
  return graph.add(
    'feOffset',
    {
      dx: String(motion.distance * rate),
      dy: String(motion.distance * rate * vertical),
      result: name,
    },
    'flat',
    field.channels,
    { in: field },
  );
}
