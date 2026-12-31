import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralSelectSkin } from '../neutral-select.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function select(t: KitTokens): ComponentSkinParts {
  const { square, label, caption, panel } = surfacePaint(t);
  return paintParts(buildNeutralSelectSkin(t), {
    root: { ...label, maxWidth: 420 },
    trigger: { ...square, bg: t.colors.well },
    valueText: label,
    surface: panel,
    status: caption,
    clearButton: square,
  });
}
