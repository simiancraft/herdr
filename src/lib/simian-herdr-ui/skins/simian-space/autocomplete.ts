import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralAutocompleteSkin } from '../neutral-autocomplete.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function autocomplete(t: KitTokens): ComponentSkinParts {
  const { square, label, caption, panel } = surfacePaint(t);
  return paintParts(buildNeutralAutocompleteSkin(t), {
    root: { ...label, maxWidth: 440 },
    control: square,
    editor: label,
    surface: panel,
    suggestion: square,
    suggestionLabel: label,
    suggestionMeta: caption,
    freeTextNotice: caption,
  });
}
