import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralCommandSkin } from '../neutral-command.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function command(t: KitTokens): ComponentSkinParts {
  const { square, band, label, rule, caption, panel } = surfacePaint(t);
  return paintParts(buildNeutralCommandSkin(t), {
    root: panel,
    searchBar: { ...square, ...rule, bg: t.colors.well },
    input: label,
    countReadout: caption,
    groupLabel: band,
    item: square,
    itemLabel: label,
    itemDescription: caption,
    itemShortcut: caption,
    footer: caption,
  });
}
