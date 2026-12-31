import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralComboboxSkin } from '../neutral-combobox.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function combobox(t: KitTokens): ComponentSkinParts {
  const { square, band, label, caption, panel } = surfacePaint(t);
  return paintParts(buildNeutralComboboxSkin(t), {
    root: { ...label, maxWidth: 440 },
    control: square,
    editor: label,
    committedReadout: { ...square, ...label, bg: t.colors.plate },
    surface: panel,
    groupLabel: band,
    option: square,
    optionLabel: label,
    optionDescription: caption,
    optionMeta: caption,
  });
}
