import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralTriggerMenuSkin } from '../neutral-trigger-menu.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function triggerMenu(t: KitTokens): ComponentSkinParts {
  const { square, plate, label } = surfacePaint(t);
  return paintParts(buildNeutralTriggerMenuSkin(t), {
    trigger: square,
    triggerLabel: label,
    surface: plate,
  });
}
