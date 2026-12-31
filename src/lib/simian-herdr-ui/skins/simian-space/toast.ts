import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralToastSkin } from '../neutral-toast.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function toast(t: KitTokens): ComponentSkinParts {
  const { square, plate, title, caption } = surfacePaint(t);
  return paintParts(buildNeutralToastSkin(t), {
    root: plate,
    title,
    description: caption,
    timestamp: caption,
    action: square,
    dismiss: square,
  });
}
