import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralMomentRowsSkin } from '../neutral-moment-rows.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function momentRows(t: KitTokens): ComponentSkinParts {
  const { square, caption } = surfacePaint(t);
  return paintParts(buildNeutralMomentRowsSkin(t), { plot: square, rowLabel: caption });
}
