import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralHoverCardSkin } from '../neutral-hover-card.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function hoverCard(t: KitTokens): ComponentSkinParts {
  const { square, title, label, rule, caption, panel } = surfacePaint(t);
  return paintParts(buildNeutralHoverCardSkin(t), {
    surface: panel,
    header: rule,
    title,
    eyebrow: { ...label, textColor: t.colors.accent },
    subtitle: caption,
    body: label,
    footer: caption,
    trigger: square,
  });
}
