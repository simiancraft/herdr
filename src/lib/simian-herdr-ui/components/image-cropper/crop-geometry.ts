/** Where a crop frame stands in its picture, and how large the preview of it is. */

import {
  type CropClampOptions,
  type CropRect,
  clampCropRect,
  type ViewportSize,
} from '../../behaviors/viewport.ts';

export type CropAspectPreset = 'free' | '1:1' | '16:9' | '4:3';

export function computePreviewMetrics(
  crop: CropRect,
  imageSize: ViewportSize,
  previewMaxWidth: number,
): {
  readonly width: number;
  readonly height: number;
  readonly scaledImageW: number;
  readonly scaledImageH: number;
  readonly offsetX: number;
  readonly offsetY: number;
} {
  const cropW = Math.max(1, crop.width);
  const cropH = Math.max(1, crop.height);
  const boxWidth =
    cropW >= cropH ? previewMaxWidth : Math.max(1, Math.round((previewMaxWidth * cropW) / cropH));
  const boxHeight =
    cropW >= cropH ? Math.max(1, Math.round((previewMaxWidth * cropH) / cropW)) : previewMaxWidth;
  const scale = boxWidth / cropW;
  return {
    width: boxWidth,
    height: boxHeight,
    scaledImageW: Math.max(1, Math.round(imageSize.width * scale)),
    scaledImageH: Math.max(1, Math.round(imageSize.height * scale)),
    offsetX: -Math.round(crop.x * scale),
    offsetY: -Math.round(crop.y * scale),
  };
}

export function computeDefaultCrop(
  imageSize: ViewportSize,
  minCropSize: number,
  clampOpts: CropClampOptions,
): CropRect {
  const rawW = Math.max(minCropSize, Math.round(imageSize.width * 0.6));
  const rawH = Math.max(minCropSize, Math.round(imageSize.height * 0.6));
  const sized = clampCropRect({ x: 0, y: 0, width: rawW, height: rawH }, imageSize, clampOpts);
  return clampCropRect(
    {
      x: Math.round((imageSize.width - sized.width) / 2),
      y: Math.round((imageSize.height - sized.height) / 2),
      width: sized.width,
      height: sized.height,
    },
    imageSize,
    clampOpts,
  );
}

export function recenterClampedCrop(
  current: CropRect,
  targetW: number,
  targetH: number,
  imageSize: ViewportSize,
  clampOpts: CropClampOptions,
): CropRect {
  const sized = clampCropRect(
    { x: 0, y: 0, width: targetW, height: targetH },
    imageSize,
    clampOpts,
  );
  const centerX = current.x + current.width / 2;
  const centerY = current.y + current.height / 2;
  return clampCropRect(
    {
      x: centerX - sized.width / 2,
      y: centerY - sized.height / 2,
      width: sized.width,
      height: sized.height,
    },
    imageSize,
    clampOpts,
  );
}

export function aspectPresetToRatio(preset: CropAspectPreset): number | null {
  switch (preset) {
    case '1:1':
      return 1;
    case '16:9':
      return 16 / 9;
    case '4:3':
      return 4 / 3;
    case 'free':
      return null;
  }
}

export function isCropAspectPreset(value: unknown): value is CropAspectPreset {
  return value === 'free' || value === '1:1' || value === '16:9' || value === '4:3';
}

export function sameCropRect(left: CropRect, right: CropRect): boolean {
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}
