import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralSparklineSkin } from '../neutral-sparkline.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function sparkline(t: KitTokens): ComponentSkinParts {
  const { square, plate, label, caption } = surfacePaint(t);
  return paintParts(buildNeutralSparklineSkin(t), {
    root: { ...plate, bg: t.colors.glass, maxWidth: 460 },
    label,
    plotFrame: { ...square, bg: t.colors.transparent, borderWidth: 0 },
    value: label,
    unit: caption,
    empty: caption,
  });
}
