import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralArtRowSkin } from '../neutral-art-row.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function artRow(t: KitTokens): ComponentSkinParts {
  const { square, title } = surfacePaint(t);
  return paintParts(buildNeutralArtRowSkin(t), {
    root: square,
    start: square,
    end: square,
    lines: square,
    toggle: square,
    title: { fontFamily: title.fontFamily },
    line: { fontFamily: title.fontFamily },
  });
}
