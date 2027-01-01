import { expect, test } from 'bun:test';
import {
  pictureSize,
  smallerPicture,
  textureWidth,
  turningWidth,
} from '../../../../../src/mods/simian-space/model/body/picture-size.ts';

test('a picture is never made larger than asked for, but above 32 px always sharp enough', () => {
  expect([8, 32, 33, 96, 255, 256, 511, 512, 900].map(pictureSize)).toEqual([
    32, 32, 96, 96, 96, 256, 256, 512, 512,
  ]);
});

test('the smaller pictures lead down to the smallest', () => {
  expect(([512, 256, 96, 32] as const).map(smallerPicture)).toEqual([256, 96, 32, 32]);
  expect(textureWidth(512)).toBeGreaterThan(textureWidth(256));
});

test('the largest turning picture is drawn 320 px wide, the others at their own size', () => {
  expect([32, 96, 256, 512].map((size) => turningWidth(size as 512))).toEqual([32, 96, 256, 320]);
});
