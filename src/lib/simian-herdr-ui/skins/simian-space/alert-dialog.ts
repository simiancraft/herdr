import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralAlertDialogSkin } from '../neutral-alert-dialog.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function alertDialog(t: KitTokens): ComponentSkinParts {
  const { square, plate, title, label, rule, caption } = surfacePaint(t);
  return paintParts(buildNeutralAlertDialogSkin(t), {
    panel: { ...plate, borderColor: t.colors.danger },
    veil: square,
    header: rule,
    title,
    description: caption,
    body: label,
    footer: label,
    trigger: square,
    close: square,
    symbol: square,
  });
}
