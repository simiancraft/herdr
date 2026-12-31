import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralPopoverSkin } from '../neutral-popover.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function popover(t: KitTokens): ComponentSkinParts {
  const { square, title, label, rule, caption, panel } = surfacePaint(t);
  return paintParts(buildNeutralPopoverSkin(t), {
    surface: panel,
    header: rule,
    title,
    description: caption,
    body: label,
    footer: label,
    trigger: square,
    close: square,
  });
}
