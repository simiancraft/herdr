import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralPreferencesSkin } from '../neutral-preferences.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function preferences(t: KitTokens): ComponentSkinParts {
  const { square, plate, label, rule } = surfacePaint(t);
  return paintParts(buildNeutralPreferencesSkin(t), {
    root: { ...plate, bg: t.colors.glass, maxWidth: 740 },
    groupBody: label,
    settingRow: { ...square, ...rule },
    dirtyIndicator: label,
  });
}
