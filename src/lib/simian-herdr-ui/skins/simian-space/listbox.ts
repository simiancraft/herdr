import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralListboxSkin } from '../neutral-listbox.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function listbox(t: KitTokens): ComponentSkinParts {
  const { square, plate, band, label, caption } = surfacePaint(t);
  return paintParts(buildNeutralListboxSkin(t), {
    root: { ...plate, bg: t.colors.glass, maxWidth: 480 },
    groupLabel: band,
    option: square,
    label,
    description: caption,
    meta: caption,
  });
}
