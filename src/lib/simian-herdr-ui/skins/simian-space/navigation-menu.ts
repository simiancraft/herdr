import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralNavigationMenuSkin } from '../neutral-navigation-menu.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function navigationMenu(t: KitTokens): ComponentSkinParts {
  const { square, plate, label, caption, panel } = surfacePaint(t);
  return paintParts(buildNeutralNavigationMenuSkin(t), {
    root: { ...label, maxWidth: 740 },
    list: plate,
    link: square,
    trigger: square,
    label,
    viewport: panel,
    subLink: square,
    subDescription: caption,
  });
}
