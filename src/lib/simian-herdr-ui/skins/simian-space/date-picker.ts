import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralDatePickerSkin } from '../neutral-date-picker.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function datePicker(t: KitTokens): ComponentSkinParts {
  const { square, label, caption, panel } = surfacePaint(t);
  return paintParts(buildNeutralDatePickerSkin(t), {
    root: label,
    trigger: { ...square, bg: t.colors.plate },
    surface: panel,
    status: caption,
  });
}
