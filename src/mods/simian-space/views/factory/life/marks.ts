/** A factory's own color, mark, and dash, as the charts take them. */

import type { Color } from 'gpui-kit';
import type { ChartMark } from '../../../../../lib/simian-herdr-ui/behaviors/mark-geometry.ts';
import type { TrendDash } from '../../../../../lib/simian-herdr-ui/behaviors/trend-geometry.ts';
import {
  FACTORY_LOOK_SWATCHES,
  type FactoryColorId,
  type ResolvedFactoryLook,
} from '../../../model/factory/looks.ts';

export interface LifeInk {
  readonly color: Color;
  readonly glyph: string;
  readonly mark: ChartMark;
  readonly dash: TrendDash;
}

const INKS: Readonly<Record<FactoryColorId, readonly [ChartMark, TrendDash]>> = {
  cobalt: ['circle', 'solid'],
  orchid: ['diamond', 'long-dash'],
  citron: ['triangle-up', 'dashed'],
  iris: ['square', 'dashed'],
  glacier: ['triangle-down', 'dotted'],
  cerise: ['ring', 'long-dash'],
  chartreuse: ['diamond-hollow', 'dashed'],
  amethyst: ['triangle-up-hollow', 'dotted'],
  periwinkle: ['square-hollow', 'long-dash'],
  mauve: ['triangle-down-hollow', 'dotted'],
};

/** Returns how a factory is drawn; without a look, as the first swatch. */
export function inkOf(look: ResolvedFactoryLook | undefined): LifeInk {
  const id = look?.colorId ?? 'cobalt';
  const swatch = look?.swatch ?? FACTORY_LOOK_SWATCHES[0];
  const [mark, dash] = INKS[id];
  return { color: (swatch?.hex ?? '') as Color, glyph: swatch?.mark ?? '', mark, dash };
}
