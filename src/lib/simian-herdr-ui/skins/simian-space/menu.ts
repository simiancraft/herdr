import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralMenuSkin } from '../neutral-menu.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function menu(t: KitTokens): ComponentSkinParts {
  const { square, plate, band, label, caption } = surfacePaint(t);
  return paintParts(buildNeutralMenuSkin(t), {
    root: { ...plate, maxWidth: 360 },
    groupLabel: band,
    item: square,
    checkboxItem: square,
    radioItem: square,
    label,
    shortcut: caption,
  });
}
