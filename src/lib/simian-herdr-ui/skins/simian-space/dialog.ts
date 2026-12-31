import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralDialogSkin } from '../neutral-dialog.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function dialog(t: KitTokens): ComponentSkinParts {
  const { square, title, label, rule, caption, panel } = surfacePaint(t);
  return paintParts(buildNeutralDialogSkin(t), {
    panel,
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
