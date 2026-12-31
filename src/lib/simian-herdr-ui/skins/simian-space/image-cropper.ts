import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralImageCropperSkin } from '../neutral-image-cropper.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function imageCropper(t: KitTokens): ComponentSkinParts {
  const { square, plate, band, label, rule, caption } = surfacePaint(t);
  return paintParts(buildNeutralImageCropperSkin(t), {
    root: { ...plate, bg: t.colors.glass, maxWidth: 760 },
    toolbar: { ...band, ...rule },
    stage: square,
    cropFrame: square,
    previewPane: { ...band, minWidth: 0, flexShrink: 1 },
    previewViewport: square,
    readout: label,
    hostNote: caption,
    footer: caption,
  });
}
