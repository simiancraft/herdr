import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralTickStripSkin } from '../neutral-tick-strip.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function tickStrip(t: KitTokens): ComponentSkinParts {
  const { square, caption, label } = surfacePaint(t);
  return paintParts(buildNeutralTickStripSkin(t), {
    name: { ...label, fontWeight: t.fontWeight.semibold },
    note: caption,
    strip: square,
    reading: { ...square, borderColor: t.colors.rule },
    empty: caption,
  });
}
