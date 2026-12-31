import { describe, expect, test } from 'bun:test';
import type { CropRect } from '../../../../src/lib/simian-herdr-ui/behaviors/viewport.ts';
import type {
  CropAspectPreset,
  ImageCropperApi,
  ImageCropperChangeReason,
  ImageCropperController,
  ImageCropperOptions,
  ImageCropperPrimitiveInstance,
  ImageCropperRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/image-cropper/image-cropper.ts';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { createImageCropperController, imageCropperPrimitive, renderImageCropper } = await import(
  '../../../../src/lib/simian-herdr-ui/components/image-cropper/image-cropper.ts'
);
const { IMAGE_CROPPER_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/image-cropper/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

const SAMPLE_SRC = 'mods/simian-space/galaxy.webp';

function parseCropAttr(raw: string | undefined): CropRect {
  const parts = (raw ?? '').split(',').map((item) => Number.parseInt(item, 10));
  return {
    x: parts[0] ?? 0,
    y: parts[1] ?? 0,
    width: parts[2] ?? 0,
    height: parts[3] ?? 0,
  };
}

describe('components/image-cropper', () => {
  test('supports keyboard nudging, Alt+Arrow and +/- resizing, Home key reset, and Enter accept within bounds', () => {
    const reasons: ImageCropperChangeReason[] = [];
    const accepted: CropRect[] = [];
    const resets: CropRect[] = [];

    const primOpts: ImageCropperOptions = {
      id: 'ic-prim-check',
      src: SAMPLE_SRC,
      alt: 'Deep sky plate',
    };
    const primInst: ImageCropperPrimitiveInstance = imageCropperPrimitive.create(primOpts);
    const primApi: ImageCropperApi = primInst.api;
    expect(primApi.getAspectPreset()).toBe('free');

    const renderOpts: ImageCropperRenderOptions = {
      id: 'ic-keys',
      src: SAMPLE_SRC,
      alt: 'Spiral galaxy',
      sourceWidth: 320,
      sourceHeight: 200,
      minCropSize: 32,
      defaultCrop: { x: 80, y: 40, width: 160, height: 100 },
      onCropChange: (_crop, details) => {
        reasons.push(details.reason);
      },
      onAccept: (crop) => {
        accepted.push(crop);
      },
      onReset: (crop) => {
        resets.push(crop);
      },
    };

    const view = mountKit((ctx) => renderImageCropper(ctx, renderOpts));
    const readCrop = () =>
      parseCropAttr(
        attrOfNode(findNodeById(view.root(), 'ic-keys-cropFrame') as never, 'data-crop'),
      );

    try {
      const frame = findNodeById(view.root(), 'ic-keys-cropFrame');
      expect(frame).not.toBeNull();
      if (frame !== null) {
        expect(attrOfNode(frame, 'aria-label')).toContain('x 80, y 40, width 160, height 100');
      }

      view.focus('ic-keys-cropFrame');
      view.pressKey('ArrowRight');
      expect(readCrop()).toEqual({ x: 84, y: 40, width: 160, height: 100 });

      view.pressKey('ArrowDown', { shift: true });
      expect(readCrop()).toEqual({ x: 84, y: 56, width: 160, height: 100 });

      // Clamp against right and bottom edges.
      for (let i = 0; i < 10; i += 1) {
        view.pressKey('ArrowRight', { shift: true });
        view.pressKey('ArrowDown', { shift: true });
      }
      expect(readCrop()).toEqual({ x: 160, y: 100, width: 160, height: 100 });

      // Alt+Arrow grows/shrinks width and height within bounds.
      view.pressKey('ArrowLeft', { alt: true, shift: true });
      expect(readCrop()).toEqual({ x: 160, y: 100, width: 144, height: 100 });
      view.pressKey('ArrowUp', { alt: true, shift: true });
      expect(readCrop()).toEqual({ x: 160, y: 100, width: 144, height: 84 });

      // '+' and '-' resize symmetrically around the frame center.
      const beforeSym = readCrop();
      const centerXBefore = beforeSym.x + beforeSym.width / 2;
      const centerYBefore = beforeSym.y + beforeSym.height / 2;
      view.pressKey('-');
      const afterShrink = readCrop();
      expect(afterShrink.width).toBe(beforeSym.width - 8);
      expect(afterShrink.height).toBe(beforeSym.height - 8);
      expect(afterShrink.x + afterShrink.width / 2).toBe(centerXBefore);
      expect(afterShrink.y + afterShrink.height / 2).toBe(centerYBefore);

      view.pressKey('+');
      expect(readCrop()).toEqual(beforeSym);

      // Enter commits onAccept and reveals the accepted badge.
      view.pressKey('Enter');
      expect(accepted).toEqual([beforeSym]);
      expect(findNodeById(view.root(), 'ic-keys-accepted-badge')).not.toBeNull();
      expect(
        collectNodeText(findNodeById(view.root(), 'ic-keys-readout') as never).join(' '),
      ).toContain('Accepted');

      // Home key resets to defaultCrop and clears accepted status.
      view.pressKey('Home');
      expect(readCrop()).toEqual({ x: 80, y: 40, width: 160, height: 100 });
      expect(resets).toEqual([{ x: 80, y: 40, width: 160, height: 100 }]);
      expect(findNodeById(view.root(), 'ic-keys-accepted-badge')).toBeNull();
      expect(reasons).toContain('step-key');
      expect(reasons).toContain('resize-key');
      expect(reasons).toContain('reset');
    } finally {
      view.dispose();
    }
  });

  test('switches aspect presets and immediately re-clamps crop to 1:1, 16:9, and 4:3', () => {
    const presetChanges: CropAspectPreset[] = [];
    const view = mountKit((ctx) =>
      renderImageCropper(ctx, {
        id: 'ic-aspect',
        src: SAMPLE_SRC,
        alt: 'Aspect test frame',
        sourceWidth: 320,
        sourceHeight: 200,
        defaultCrop: { x: 60, y: 40, width: 160, height: 100 },
        onAspectPresetChange: (preset) => {
          presetChanges.push(preset);
        },
      }),
    );

    const readCrop = () =>
      parseCropAttr(
        attrOfNode(findNodeById(view.root(), 'ic-aspect-cropFrame') as never, 'data-crop'),
      );

    try {
      view.click('ic-aspect-aspect-segment-1_1');
      const square = readCrop();
      expect(square.width).toBe(square.height);
      expect(square.x).toBeGreaterThanOrEqual(0);
      expect(square.y).toBeGreaterThanOrEqual(0);
      expect(square.x + square.width).toBeLessThanOrEqual(320);
      expect(square.y + square.height).toBeLessThanOrEqual(200);

      view.click('ic-aspect-aspect-segment-16_9');
      const wide = readCrop();
      const wideRatio = wide.width / wide.height;
      expect(Math.abs(wideRatio - 16 / 9)).toBeLessThan(0.05);

      view.click('ic-aspect-aspect-segment-4_3');
      const fourThree = readCrop();
      const fourThreeRatio = fourThree.width / fourThree.height;
      expect(Math.abs(fourThreeRatio - 4 / 3)).toBeLessThan(0.05);

      expect(presetChanges).toEqual(['1:1', '16:9', '4:3']);
    } finally {
      view.dispose();
    }
  });

  test('translates on cropFrame pointer drag, resizes on resizeHandle drag, and updates live preview before accepting', () => {
    const accepted: CropRect[] = [];
    const view = mountKit((ctx) =>
      renderImageCropper(ctx, {
        id: 'ic-drag',
        src: SAMPLE_SRC,
        alt: 'Drag preview target',
        sourceWidth: 320,
        sourceHeight: 200,
        previewWidth: 144,
        minCropSize: 32,
        defaultCrop: { x: 80, y: 40, width: 160, height: 100 },
        onAccept: (crop) => accepted.push(crop),
      }),
    );

    const cx = makeFakeContext();
    const point = (x: number, y: number) => ({ position: { x, y }, local_position: { x, y } });
    const frameNode = () =>
      findNodeById(view.root(), 'ic-drag-cropFrame') as unknown as RecordedNode;
    const handleNode = () =>
      findNodeById(view.root(), 'ic-drag-resizeHandle') as unknown as RecordedNode;
    const previewImg = () => findNodeById(view.root(), 'ic-drag-preview-image') as never;
    const previewViewport = () => findNodeById(view.root(), 'ic-drag-previewViewport') as never;
    const readCrop = () =>
      parseCropAttr(
        attrOfNode(findNodeById(view.root(), 'ic-drag-cropFrame') as never, 'data-crop'),
      );

    try {
      // Initial preview geometry before any drag or accept: scale = 144 / 160 = 0.9
      expect(readLastCallArg(previewViewport(), 'w')).toBe(144);
      expect(readLastCallArg(previewViewport(), 'h')).toBe(90);
      expect(readLastCallArg(previewImg(), 'left')).toBe(-72);
      expect(readLastCallArg(previewImg(), 'top')).toBe(-36);
      expect(readLastCallArg(previewImg(), 'w')).toBe(288);
      expect(readLastCallArg(previewImg(), 'h')).toBe(180);

      // Verify 4 non-overlapping veil mask bands surround the crop rectangle.
      expect(readLastCallArg(findNodeById(view.root(), 'ic-drag-mask-top') as never, 'h')).toBe(40);
      expect(
        readLastCallArg(findNodeById(view.root(), 'ic-drag-mask-bottom') as never, 'top'),
      ).toBe(140);
      expect(readLastCallArg(findNodeById(view.root(), 'ic-drag-mask-bottom') as never, 'h')).toBe(
        60,
      );
      expect(readLastCallArg(findNodeById(view.root(), 'ic-drag-mask-left') as never, 'w')).toBe(
        80,
      );
      expect(
        readLastCallArg(findNodeById(view.root(), 'ic-drag-mask-right') as never, 'left'),
      ).toBe(240);
      expect(readLastCallArg(findNodeById(view.root(), 'ic-drag-mask-right') as never, 'w')).toBe(
        80,
      );

      // Drag cropFrame by (+40, +20) via windowDrag.
      frameNode().mouseDown.get('left')?.({ ...point(100, 60), button: 'left' }, cx);
      view.rerender();
      const frameMove = frameNode().calls.find((c) => c.method === 'on_window_mouse_move')?.args[0];
      const frameUp = frameNode().calls.find((c) => c.method === 'on_window_mouse_up')?.args[1];
      expect(typeof frameMove).toBe('function');
      expect(typeof frameUp).toBe('function');

      (frameMove as (ev: unknown, ctx: unknown) => void)(
        { ...point(140, 80), pressed_button: 'left' },
        cx,
      );
      view.rerender();

      expect(readCrop()).toEqual({ x: 120, y: 60, width: 160, height: 100 });
      // Live preview updates immediately BEFORE clicking Accept: offset = (-120*0.9, -60*0.9) = (-108, -54).
      expect(accepted).toEqual([]);
      expect(readLastCallArg(previewImg(), 'left')).toBe(-108);
      expect(readLastCallArg(previewImg(), 'top')).toBe(-54);

      (frameUp as (ev: unknown, ctx: unknown) => void)({ ...point(140, 80), button: 'left' }, cx);
      view.rerender();

      // Further moves after mouseUp are ignored.
      const frameMoveAfter = frameNode().calls.find((c) => c.method === 'on_window_mouse_move')
        ?.args[0];
      (frameMoveAfter as (ev: unknown, ctx: unknown) => void)(
        { ...point(200, 120), pressed_button: 'left' },
        cx,
      );
      view.rerender();
      expect(readCrop()).toEqual({ x: 120, y: 60, width: 160, height: 100 });

      // Drag SE resizeHandle by (-80, -20) -> 80x80 square crop, still inside bounds.
      handleNode().mouseDown.get('left')?.({ ...point(280, 160), button: 'left' }, cx);
      view.rerender();
      const resizeMove = handleNode().calls.find((c) => c.method === 'on_window_mouse_move')
        ?.args[0];
      const resizeUp = handleNode().calls.find((c) => c.method === 'on_window_mouse_up')?.args[1];
      expect(typeof resizeMove).toBe('function');
      expect(typeof resizeUp).toBe('function');

      (resizeMove as (ev: unknown, ctx: unknown) => void)(
        { ...point(200, 140), pressed_button: 'left' },
        cx,
      );
      view.rerender();
      expect(readCrop()).toEqual({ x: 120, y: 60, width: 80, height: 80 });
      // Preview box resized proportionally to 144x144 (scale = 144/80 = 1.8) before accepting.
      expect(readLastCallArg(previewViewport(), 'w')).toBe(144);
      expect(readLastCallArg(previewViewport(), 'h')).toBe(144);
      expect(readLastCallArg(previewImg(), 'w')).toBe(576);
      expect(readLastCallArg(previewImg(), 'h')).toBe(360);
      expect(readLastCallArg(previewImg(), 'left')).toBe(-216);
      expect(readLastCallArg(previewImg(), 'top')).toBe(-108);

      // Clamps down to minCropSize when dragged past minimum.
      (resizeMove as (ev: unknown, ctx: unknown) => void)(
        { ...point(0, 0), pressed_button: 'left' },
        cx,
      );
      view.rerender();
      expect(readCrop()).toEqual({ x: 120, y: 60, width: 32, height: 32 });

      (resizeUp as (ev: unknown, ctx: unknown) => void)({ ...point(0, 0), button: 'left' }, cx);
      view.rerender();

      // Clicking Accept crop commits current crop.
      view.click('ic-drag-accept');
      expect(accepted).toEqual([{ x: 120, y: 60, width: 32, height: 32 }]);
      expect(findNodeById(view.root(), 'ic-drag-accepted-badge')).not.toBeNull();

      // Clicking Reset restores initial defaultCrop.
      view.click('ic-drag-reset');
      expect(readCrop()).toEqual({ x: 80, y: 40, width: 160, height: 100 });
      expect(findNodeById(view.root(), 'ic-drag-accepted-badge')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('enforces readOnly and disabled guards and supports external controller', () => {
    const roChanges: CropRect[] = [];
    const roView = mountKit((ctx) =>
      renderImageCropper(ctx, {
        id: 'ic-ro',
        src: SAMPLE_SRC,
        alt: 'Read-only frame',
        defaultCrop: { x: 40, y: 20, width: 120, height: 80 },
        readOnly: true,
        onCropChange: (crop) => roChanges.push(crop),
        onAccept: (crop) => roChanges.push(crop),
      }),
    );
    try {
      expect(findNodeById(roView.root(), 'ic-ro-resizeHandle')).toBeNull();
      roView.focus('ic-ro-cropFrame');
      roView.pressKey('ArrowRight');
      roView.pressKey('Enter');
      roView.click('ic-ro-aspect-segment-1_1');
      roView.click('ic-ro-accept');
      roView.click('ic-ro-reset');
      expect(roChanges).toEqual([]);
    } finally {
      roView.dispose();
    }

    const disChanges: CropRect[] = [];
    const disView = mountKit((ctx) =>
      renderImageCropper(ctx, {
        id: 'ic-dis',
        src: SAMPLE_SRC,
        alt: 'Disabled frame',
        defaultCrop: { x: 40, y: 20, width: 120, height: 80 },
        disabled: true,
        onCropChange: (crop) => disChanges.push(crop),
        onAccept: (crop) => disChanges.push(crop),
      }),
    );
    try {
      disView.focus('ic-dis-cropFrame');
      disView.pressKey('ArrowRight');
      disView.pressKey('Enter');
      disView.click('ic-dis-aspect-segment-16_9');
      expect(disChanges).toEqual([]);
    } finally {
      disView.dispose();
    }

    const controller: ImageCropperController = createImageCropperController();
    const ctrlView = mountKit((ctx) =>
      renderImageCropper(ctx, {
        id: 'ic-ctrl',
        src: SAMPLE_SRC,
        alt: 'Controller frame',
        defaultCrop: { x: 20, y: 20, width: 100, height: 100 },
        controller,
      }),
    );
    try {
      expect(controller.call((api) => api.nudge(12, 8))).toBe(true);
      ctrlView.rerender();
      expect(controller.call((api) => api.getCrop())).toEqual({
        x: 32,
        y: 28,
        width: 100,
        height: 100,
      });
      expect(controller.call((api) => api.accept())).toBe(true);
      ctrlView.rerender();
      expect(controller.call((api) => api.isAccepted())).toBe(true);
    } finally {
      ctrlView.dispose();
    }
  });

  test('renders all catalogue scenes in regular and compact density with zero duplicate IDs and lean part counts', () => {
    for (const scene of IMAGE_CROPPER_CATALOGUE_ENTRY.scenes) {
      for (const density of ['regular', 'compact'] as const) {
        const view = mountKit((ctx) => scene.render({ ...ctx, density }));
        try {
          expect(findDuplicateIds(view.root())).toEqual([]);
        } finally {
          view.dispose();
        }
      }
    }

    const fullScene = IMAGE_CROPPER_CATALOGUE_ENTRY.scenes[0];
    expect(fullScene).toBeDefined();
    if (fullScene === undefined) return;

    const fullView = mountKit((ctx) => fullScene.render(ctx));
    try {
      const allNodes = findAllNodes(fullView.root());
      const skinParts = allNodes.filter((node) => getPartMeta(node) !== undefined);
      expect(skinParts.length).toBeLessThanOrEqual(30);
      expect(skinParts.length).toBe(27);
      expect(allNodes.length).toBe(38);
    } finally {
      fullView.dispose();
    }
  });
});
