import { describe, expect, test } from 'bun:test';
import {
  aspectPresetToRatio,
  computeDefaultCrop,
  computePreviewMetrics,
  isCropAspectPreset,
  recenterClampedCrop,
  sameCropRect,
} from '../../../../src/lib/simian-herdr-ui/components/image-cropper/crop-geometry.ts';

const picture = { width: 400, height: 300 };
const free = { minWidth: 16, minHeight: 16, aspectRatio: null };

describe('crop geometry', () => {
  test('the first crop takes 60 percent of the picture and stands in its middle', () => {
    expect(computeDefaultCrop(picture, 16, free)).toEqual({
      x: 80,
      y: 60,
      width: 240,
      height: 180,
    });
    expect(computeDefaultCrop(picture, 16, { ...free, aspectRatio: 1 })).toEqual({
      x: 80,
      y: 30,
      width: 240,
      height: 240,
    });
  });

  test('the preview keeps the shape of the crop and gives its longer side the full size', () => {
    expect(computePreviewMetrics({ x: 80, y: 60, width: 240, height: 180 }, picture, 160)).toEqual({
      width: 160,
      height: 120,
      scaledImageW: 267,
      scaledImageH: 200,
      offsetX: -53,
      offsetY: -40,
    });
    expect(computePreviewMetrics({ x: 10, y: 20, width: 90, height: 180 }, picture, 160)).toEqual({
      width: 80,
      height: 160,
      scaledImageW: 356,
      scaledImageH: 267,
      offsetX: -9,
      offsetY: -18,
    });
  });

  test('a new size keeps the middle of the crop, but never leaves the picture', () => {
    const middle = { x: 100, y: 100, width: 100, height: 100 };
    const corner = { x: 0, y: 0, width: 40, height: 40 };
    expect(recenterClampedCrop(middle, 50, 50, picture, free)).toEqual({
      x: 125,
      y: 125,
      width: 50,
      height: 50,
    });
    expect(recenterClampedCrop(corner, 80, 80, picture, free)).toEqual({
      x: 0,
      y: 0,
      width: 80,
      height: 80,
    });
  });

  test('each preset has its ratio, and only the four names are presets', () => {
    expect(aspectPresetToRatio('free')).toBeNull();
    expect(aspectPresetToRatio('1:1')).toBe(1);
    expect(aspectPresetToRatio('16:9')).toBe(16 / 9);
    expect(aspectPresetToRatio('4:3')).toBe(4 / 3);
    expect(isCropAspectPreset('4:3')).toBe(true);
    expect(isCropAspectPreset('3:4')).toBe(false);
  });

  test('two crops are the same when all four numbers are', () => {
    const crop = { x: 1, y: 2, width: 3, height: 4 };
    expect(sameCropRect(crop, { ...crop })).toBe(true);
    expect(sameCropRect(crop, { ...crop, height: 5 })).toBe(false);
  });
});
