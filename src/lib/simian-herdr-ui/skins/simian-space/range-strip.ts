import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralRangeStripSkin } from '../neutral-range-strip.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function rangeStrip(t: KitTokens): ComponentSkinParts {
  const { square } = surfacePaint(t);
  return paintParts(buildNeutralRangeStripSkin(t), { strip: square, frame: square });
}
