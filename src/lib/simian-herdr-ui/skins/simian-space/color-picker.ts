import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralColorPickerSkin } from '../neutral-color-picker.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function colorPicker(t: KitTokens): ComponentSkinParts {
  const { square, plate, label, rule, caption } = surfacePaint(t);
  return paintParts(buildNeutralColorPickerSkin(t), {
    root: { ...plate, bg: t.colors.glass, maxWidth: 420 },
    previewRow: rule,
    swatch: square,
    hexField: { ...label, ...square },
    metaReadout: caption,
    presetSwatch: square,
    hostNote: caption,
  });
}
