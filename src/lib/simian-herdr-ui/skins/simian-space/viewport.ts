import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralViewportSkin } from '../neutral-viewport.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function viewport(t: KitTokens): ComponentSkinParts {
  const { square, plate, band, label, rule } = surfacePaint(t);
  return paintParts(buildNeutralViewportSkin(t), {
    root: { ...plate, bg: t.colors.glass },
    toolbar: { ...band, ...rule },
    hud: { ...square, ...label },
    stage: { bg: t.colors.veil },
    item: { ...square, ...label, bg: t.colors.plate },
  });
}
