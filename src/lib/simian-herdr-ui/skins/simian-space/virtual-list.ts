import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralVirtualListSkin } from '../neutral-virtual-list.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function virtualList(t: KitTokens): ComponentSkinParts {
  const { square, plate, band, label, rule, caption } = surfacePaint(t);
  return paintParts(buildNeutralVirtualListSkin(t), {
    root: { ...plate, bg: t.colors.glass },
    header: band,
    row: { ...square, ...rule },
    title: label,
    subtitle: caption,
    meta: { ...label, textColor: t.colors.accent },
  });
}
