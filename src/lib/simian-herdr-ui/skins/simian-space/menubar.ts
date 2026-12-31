import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralMenubarSkin } from '../neutral-menubar.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function menubar(t: KitTokens): ComponentSkinParts {
  const { square, plate, label, panel } = surfacePaint(t);
  return paintParts(buildNeutralMenubarSkin(t), {
    root: { ...plate, maxWidth: 640 },
    trigger: square,
    triggerLabel: label,
    popupSurface: panel,
  });
}
