import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralDrawerSkin } from '../neutral-drawer.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function drawer(t: KitTokens): ComponentSkinParts {
  const { square, plate, title, label, rule, caption } = surfacePaint(t);
  return paintParts(buildNeutralDrawerSkin(t), {
    panel: plate,
    veil: square,
    header: rule,
    title,
    description: caption,
    body: label,
    footer: label,
    trigger: square,
    close: square,
  });
}
