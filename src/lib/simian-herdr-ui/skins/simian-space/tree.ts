import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralTreeSkin } from '../neutral-tree.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function tree(t: KitTokens): ComponentSkinParts {
  const { square, plate, band, label, rule, caption } = surfacePaint(t);
  return paintParts(buildNeutralTreeSkin(t), {
    root: { ...plate, bg: t.colors.glass, maxWidth: 660 },
    ancestryBar: { ...band, ...rule },
    ancestryTrail: label,
    ancestryDetail: caption,
    item: square,
    label,
    detail: caption,
  });
}
