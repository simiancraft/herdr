import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralStatSkin } from '../neutral-stat.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function stat(t: KitTokens): ComponentSkinParts {
  const { caption } = surfacePaint(t);
  return paintParts(buildNeutralStatSkin(t), {
    unit: caption,
    note: caption,
  });
}
