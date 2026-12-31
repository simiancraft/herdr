/**
 * Kitchen-sink catalogue scenes for `image-cropper`, demonstrating interactive
 * crop framing with live clipped preview and aspect presets, square 1:1 avatar
 * framing with committed readout and host capability note, and read-only locked
 * crop inspection.
 */

import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderImageCropper } from './image-cropper.ts';

const SAMPLE_IMAGE_SRC = 'mods/simian-space/galaxy.webp';
const HOST_CAPABILITY_NOTE = 'Commits bounded crop coordinates; raster export stays with the host.';

export const IMAGE_CROPPER_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'image-cropper',
  title: 'Image Cropper',
  category: 'canvas-and-charts',
  summary: 'Frame part of an image and preview the intended crop before accepting.',
  parts: [
    'root',
    'toolbar',
    'workspace',
    'stage',
    'cropFrame',
    'resizeHandle',
    'previewPane',
    'previewViewport',
    'readout',
    'hostNote',
    'footer',
  ],
  scenes: [
    {
      id: 'image-cropper-interactive',
      title: 'Interactive framing and live preview',
      description:
        'Drag the crop frame or corner handle, switch Free, 1:1, 16:9, or 4:3 presets, or use arrow keys, the Home key, and Enter to preview before accepting.',
      render: (ctx) =>
        renderImageCropper(ctx, {
          id: 'scene-image-cropper-interactive',
          src: SAMPLE_IMAGE_SRC,
          alt: 'Spiral galaxy backdrop',
          defaultCrop: { x: 64, y: 36, width: 176, height: 112 },
          defaultAspectPreset: 'free',
          showAspectControls: true,
          showActions: true,
          hostNote: HOST_CAPABILITY_NOTE,
        }),
    },
    {
      id: 'image-cropper-avatar-square',
      title: 'Square 1:1 avatar framing',
      description:
        'Locks a square 1:1 crop with a committed coordinate readout and a concise host capability note.',
      render: (ctx) =>
        renderImageCropper(ctx, {
          id: 'scene-image-cropper-avatar',
          src: SAMPLE_IMAGE_SRC,
          alt: 'Galaxy core avatar frame',
          defaultAspectPreset: '1:1',
          defaultCrop: { x: 100, y: 40, width: 120, height: 120 },
          defaultAccepted: true,
          hostNote: HOST_CAPABILITY_NOTE,
        }),
    },
    {
      id: 'image-cropper-readonly',
      title: 'Read-only locked crop inspection',
      description:
        'Presents a locked 16:9 crop region and live clipped preview for non-destructive review.',
      render: (ctx) =>
        renderImageCropper(ctx, {
          id: 'scene-image-cropper-readonly',
          src: SAMPLE_IMAGE_SRC,
          alt: 'Locked deep field frame',
          defaultAspectPreset: '16:9',
          defaultCrop: { x: 48, y: 32, width: 192, height: 108 },
          readOnly: true,
          showAspectControls: false,
          showActions: false,
        }),
    },
  ],
};
