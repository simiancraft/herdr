/**
 * Headless `image-cropper` primitive and GPUI adapter renderer.
 *
 * Frames a bounded crop rectangle over a source image with 4 non-overlapping
 * darkened veil bands, a focusable keyboard-and-pointer crop frame, an SE
 * corner resize handle, rule-of-thirds hairlines, aspect ratio presets
 * (`free`, `1:1`, `16:9`, `4:3`), a live clipped preview updated before
 * accepting, monospace coordinate readouts, and Reset and Accept crop actions.
 */

import { div, image, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type CropClampOptions,
  type CropRect,
  clampCropRect,
  nudgeCropRect,
  type ViewportSize,
} from '../../behaviors/viewport.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type KitPointerEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
  type Store,
} from '../../store.ts';
import { renderButton } from '../button/button.ts';
import {
  renderSegmentedControl,
  segmentedControlPrimitive,
} from '../segmented-control/segmented-control.ts';

export type CropAspectPreset = 'free' | '1:1' | '16:9' | '4:3';

export type ImageCropperChangeReason =
  'drag' | 'resize' | 'step-key' | 'resize-key' | 'aspect-preset' | 'reset' | 'imperative';

type CropDispatch = ChangeDispatchOptions<ImageCropperChangeReason>;

interface ImageCropperDragState {
  readonly mode: 'move' | 'resize';
  readonly startX: number;
  readonly startY: number;
  readonly startCrop: CropRect;
}

interface ImageCropperPartState {
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly active: boolean;
  readonly selected: boolean;
}

interface ImageCropperStoreState {
  readonly src: string;
  readonly alt: string;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly previewWidth: number;
  readonly minCropSize: number;
  readonly crop: CropRect;
  readonly initialCrop: CropRect;
  readonly aspectPreset: CropAspectPreset;
  readonly initialAspectPreset: CropAspectPreset;
  readonly acceptedCrop: CropRect | null;
  readonly showAspectControls: boolean;
  readonly showActions: boolean;
  readonly hostNote: string;
  readonly ariaLabel: string;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly drag: ImageCropperDragState | null;
}

export interface ImageCropperApi {
  readonly getCrop: () => CropRect;
  readonly getAspectPreset: () => CropAspectPreset;
  readonly getAcceptedCrop: () => CropRect | null;
  readonly isAccepted: () => boolean;
  readonly isDragging: () => boolean;
  readonly setCrop: (next: CropRect, details?: CropDispatch) => boolean;
  readonly nudge: (deltaX: number, deltaY: number, details?: CropDispatch) => boolean;
  readonly resizeBy: (
    deltaW: number,
    deltaH: number,
    symmetric?: boolean,
    details?: CropDispatch,
  ) => boolean;
  readonly setAspectPreset: (preset: CropAspectPreset, details?: CropDispatch) => boolean;
  readonly accept: () => boolean;
  readonly reset: () => boolean;
}

export type ImageCropperController = ControllerHandle<ImageCropperApi>;

export interface ImageCropperOptions extends PrimitiveBaseOptions {
  readonly src: string;
  readonly alt: string;
  readonly sourceWidth?: number | undefined;
  readonly sourceHeight?: number | undefined;
  readonly previewWidth?: number | undefined;
  readonly crop?: CropRect | undefined;
  readonly defaultCrop?: CropRect | undefined;
  readonly aspectPreset?: CropAspectPreset | undefined;
  readonly defaultAspectPreset?: CropAspectPreset | undefined;
  readonly defaultAccepted?: boolean | undefined;
  readonly minCropSize?: number | undefined;
  readonly showAspectControls?: boolean | undefined;
  readonly showActions?: boolean | undefined;
  readonly hostNote?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly onCropChange?:
    | ((crop: CropRect, details: ChangeDetails<ImageCropperChangeReason>) => void)
    | undefined;
  readonly onAspectPresetChange?:
    | ((preset: CropAspectPreset, details: ChangeDetails<ImageCropperChangeReason>) => void)
    | undefined;
  readonly onAccept?: ((crop: CropRect) => void) | undefined;
  readonly onReset?: ((crop: CropRect) => void) | undefined;
  readonly controller?: ImageCropperController | undefined;
}

export interface ImageCropperRenderOptions extends Omit<ImageCropperOptions, 'id'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: ImageCropperPrimitiveInstance | undefined;
}

const DEFAULT_SOURCE_WIDTH = 320;
const DEFAULT_SOURCE_HEIGHT = 200;
const DEFAULT_PREVIEW_WIDTH = 144;
const DEFAULT_MIN_CROP_SIZE = 32;
const KEYBOARD_STEP_PX = 4;
const KEYBOARD_SHIFT_STEP_PX = 16;

const ASPECT_PRESET_ITEMS = [
  { value: 'free', label: 'Free' },
  { value: '1:1', label: '1:1' },
  { value: '16:9', label: '16:9' },
  { value: '4:3', label: '4:3' },
] as const;

export const imageCropperPrimitive = definePrimitive({
  name: 'image-cropper',
  options: {
    src: 'string',
    alt: 'string',
    sourceWidth: 'number',
    sourceHeight: 'number',
    previewWidth: 'number',
    crop: 'value',
    defaultCrop: 'value',
    aspectPreset: 'string',
    defaultAspectPreset: 'string',
    defaultAccepted: 'boolean',
    minCropSize: 'number',
    showAspectControls: 'boolean',
    showActions: 'boolean',
    hostNote: 'string',
    ariaLabel: 'string',
    disabled: 'boolean',
    readOnly: 'boolean',
    onCropChange: 'callback',
    onAspectPresetChange: 'callback',
    onAccept: 'callback',
    onReset: 'callback',
    controller: 'value',
  },
  controlled: ['crop', 'aspectPreset'],
  state: (options: ImageCropperOptions): ImageCropperStoreState => resolveCropperState(options),
  sync: (
    options: ImageCropperOptions,
    prev: ImageCropperStoreState,
  ): Partial<ImageCropperStoreState> => resolveCropperState(options, prev),
  api: (ctx): ImageCropperApi => {
    const change = createChange<ImageCropperOptions, ImageCropperStoreState>(ctx);

    const getImageSize = (): ViewportSize => {
      const s = ctx.store.get();
      return { width: s.sourceWidth, height: s.sourceHeight };
    };

    const getClampOptions = (presetOverride?: CropAspectPreset): CropClampOptions => {
      const s = ctx.store.get();
      const preset = presetOverride ?? change.latest('aspectPreset');
      return {
        minWidth: s.minCropSize,
        minHeight: s.minCropSize,
        aspectRatio: aspectPresetToRatio(preset),
      };
    };

    const commitCrop = (candidate: CropRect, details?: CropDispatch): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly) return false;
      const clamped = clampCropRect(candidate, getImageSize(), getClampOptions());
      const current = change.latest('crop');
      if (sameCropRect(current, clamped)) return false;
      const ok = change('crop', clamped, {
        reason: details?.reason ?? 'imperative',
        source: details?.source,
      });
      if (ok && ctx.store.get().acceptedCrop !== null) {
        ctx.store.set({ acceptedCrop: null });
      }
      return ok;
    };

    const nudge = (deltaX: number, deltaY: number, details?: CropDispatch): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly) return false;
      const current = change.latest('crop');
      const next = nudgeCropRect(current, deltaX, deltaY, getImageSize(), getClampOptions());
      return commitCrop(next, {
        reason: details?.reason ?? 'step-key',
        source: details?.source,
      });
    };

    const resizeBy = (
      deltaW: number,
      deltaH: number,
      symmetric = false,
      details?: CropDispatch,
    ): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly) return false;
      const current = change.latest('crop');
      const imageSize = getImageSize();
      const clampOpts = getClampOptions();
      const ratio = clampOpts.aspectRatio ?? null;

      let targetW = current.width + deltaW;
      let targetH = current.height + deltaH;
      if (ratio !== null) {
        if (deltaW !== 0) {
          targetW = current.width + deltaW;
          targetH = targetW / ratio;
        } else if (deltaH !== 0) {
          targetH = current.height + deltaH;
          targetW = targetH * ratio;
        } else {
          return false;
        }
      }

      const next = symmetric
        ? recenterClampedCrop(current, targetW, targetH, imageSize, clampOpts)
        : clampCropRect(
            { x: current.x, y: current.y, width: targetW, height: targetH },
            imageSize,
            clampOpts,
          );
      return commitCrop(next, {
        reason: details?.reason ?? 'resize-key',
        source: details?.source,
      });
    };

    const setAspectPreset = (preset: CropAspectPreset, details?: CropDispatch): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly) return false;
      const currentPreset = change.latest('aspectPreset');
      if (currentPreset === preset) return false;
      const ok = change('aspectPreset', preset, {
        reason: details?.reason ?? 'aspect-preset',
        source: details?.source,
      });
      if (!ok) return false;

      const currentCrop = change.latest('crop');
      const imageSize = getImageSize();
      const nextOpts = getClampOptions(preset);
      const reclamped = recenterClampedCrop(
        currentCrop,
        currentCrop.width,
        currentCrop.height,
        imageSize,
        nextOpts,
      );
      if (!sameCropRect(currentCrop, reclamped)) {
        const cropOk = change('crop', reclamped, {
          reason: 'aspect-preset',
          source: details?.source,
        });
        if (cropOk && ctx.store.get().acceptedCrop !== null) {
          ctx.store.set({ acceptedCrop: null });
        }
      }
      return true;
    };

    const accept = (): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly) return false;
      const current = change.latest('crop');
      ctx.store.set({ acceptedCrop: current });
      ctx.options().onAccept?.(current);
      return true;
    };

    const reset = (): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly) return false;
      const targetPreset = ctx.isControlled('aspectPreset')
        ? change.latest('aspectPreset')
        : s.initialAspectPreset;
      if (targetPreset !== change.latest('aspectPreset')) {
        change('aspectPreset', targetPreset, { reason: 'reset', source: 'programmatic' });
      }
      const targetCrop = clampCropRect(
        s.initialCrop,
        getImageSize(),
        getClampOptions(targetPreset),
      );
      if (!sameCropRect(change.latest('crop'), targetCrop)) {
        change('crop', targetCrop, { reason: 'reset', source: 'programmatic' });
      }
      if (ctx.store.get().acceptedCrop !== null) {
        ctx.store.set({ acceptedCrop: null });
      }
      ctx.options().onReset?.(targetCrop);
      return true;
    };

    return {
      getCrop: () => change.latest('crop'),
      getAspectPreset: () => change.latest('aspectPreset'),
      getAcceptedCrop: () => ctx.store.get().acceptedCrop,
      isAccepted: () => isCropAccepted(ctx.store.get()),
      isDragging: () => ctx.store.get().drag !== null,
      setCrop: commitCrop,
      nudge,
      resizeBy,
      setAspectPreset,
      accept,
      reset,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'group',
      state: projectCropperPartState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        'data-aspect': s.aspectPreset,
        'data-crop': formatCropAttr(s.crop),
        ...(isCropAccepted(s) ? { 'data-accepted': 'true' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
      }),
    }),
    toolbar: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'toolbar',
      present: (s) => s.showAspectControls,
      keys: { none: 'Handled by embedded aspect preset segmented control' },
      state: projectCropperPartState,
      attrs: () => ({ 'aria-label': 'Aspect ratio presets' }),
    }),
    workspace: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'presentation',
      state: projectCropperPartState,
    }),
    stage: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'presentation',
      state: projectCropperPartState,
    }),
    cropFrame: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'group',
      focus: 'tab-stop',
      keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'Enter', '+', '=', '-'],
      state: projectCropperPartState,
      attrs: (s) => ({
        'aria-label': formatCropFrameAriaLabel(s),
        'data-crop': formatCropAttr(s.crop),
        ...(s.drag !== null ? { 'data-dragging': s.drag.mode } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
      }),
      on: {
        keyDown: (event, { state, api }) => handleCropKeyDown(event, state, api),
        pointerDown: (event, { state, api, store }) =>
          handleMoveDrag('down', event, state, api, store),
        pointerMove: (event, { state, api, store }) =>
          handleMoveDrag('move', event, state, api, store),
        pointerUp: (event, { state, api, store }) => handleMoveDrag('up', event, state, api, store),
      },
    }),
    resizeHandle: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'presentation',
      present: (s) => !s.readOnly,
      state: projectCropperPartState,
      attrs: (s) => ({
        'data-handle': 'se',
        ...(s.drag?.mode === 'resize' ? { 'data-dragging': 'resize' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
      on: {
        pointerDown: (event, { state, api, store }) =>
          handleResizeDrag('down', event, state, api, store),
        pointerMove: (event, { state, api, store }) =>
          handleResizeDrag('move', event, state, api, store),
        pointerUp: (event, { state, api, store }) =>
          handleResizeDrag('up', event, state, api, store),
      },
    }),
    previewPane: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'presentation',
      state: projectCropperPartState,
    }),
    previewViewport: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'img',
      state: projectCropperPartState,
      attrs: (s) => ({
        'aria-label': `Crop preview of ${s.alt}: ${s.crop.width} by ${s.crop.height} pixels`,
        'data-crop': formatCropAttr(s.crop),
        ...(isCropAccepted(s) ? { 'data-accepted': 'true' } : {}),
      }),
    }),
    readout: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'status',
      state: projectCropperPartState,
      attrs: (s) => ({
        'aria-live': 'polite',
        'data-crop': formatCropAttr(s.crop),
        ...(isCropAccepted(s) ? { 'data-accepted': 'true' } : {}),
      }),
    }),
    hostNote: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'note',
      present: (s) => s.hostNote.length > 0,
      state: projectCropperPartState,
    }),
    footer: slot<BaseSlotProps, ImageCropperPartState>({
      role: 'presentation',
      present: (s) => s.showActions,
      state: projectCropperPartState,
    }),
  }),
  agent: {
    actions: ['setCrop', 'nudge', 'resizeBy', 'setAspectPreset', 'accept', 'reset'],
  },
});

export type ImageCropperPrimitiveInstance = ReturnType<typeof imageCropperPrimitive.create>;

/** Creates an external imperative controller for an `image-cropper` instance. */
export function createImageCropperController(): ImageCropperController {
  return createController<ImageCropperApi>();
}

/** Renders an `image-cropper` component into a GPUI `NativeElement` using the active skin. */
export function renderImageCropper(
  context: KitRenderContext | undefined,
  options: ImageCropperRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, focused, tooltip, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(imageCropperPrimitive, primOpts, env, explicitInstance);
  const s = instance.getState();
  const t = env.tokens;
  const accepted = isCropAccepted(s);
  const shared = { instance, context, density };

  const toolbarEl = s.showAspectControls
    ? renderPart({
        ...shared,
        part: instance.part('toolbar'),
        container: 'row',
        children: [buildAspectControl(context, env, options.id, s, instance.api, density)],
      })
    : null;

  const stageEl = renderPart({
    ...shared,
    part: instance.part('stage'),
    styleOverride: { width: s.sourceWidth, height: s.sourceHeight },
    children: [
      image(s.src)
        .id(`${options.id}-source-image`)
        .w(s.sourceWidth)
        .h(s.sourceHeight)
        .accessibility_label(s.alt),
      ...buildMaskBands(options.id, s.crop, s.sourceWidth, s.sourceHeight, t),
      renderPart({
        ...shared,
        part: instance.part('cropFrame'),
        focused,
        tooltip,
        windowDrag: true,
        styleOverride: {
          position: 'absolute',
          inset: { left: s.crop.x, top: s.crop.y },
          width: s.crop.width,
          height: s.crop.height,
        },
        children: [
          ...buildRuleOfThirdsGrid(options.id, s.crop, t),
          renderPart({
            ...shared,
            part: instance.part('resizeHandle'),
            windowDrag: true,
          }),
        ],
      }),
    ],
  });

  const preview = computePreviewMetrics(
    s.crop,
    { width: s.sourceWidth, height: s.sourceHeight },
    s.previewWidth,
  );
  const previewViewportEl = renderPart({
    ...shared,
    part: instance.part('previewViewport'),
    styleOverride: { width: preview.width, height: preview.height },
    children: [
      image(s.src)
        .id(`${options.id}-preview-image`)
        .absolute()
        .left(preview.offsetX)
        .top(preview.offsetY)
        .w(preview.scaledImageW)
        .h(preview.scaledImageH)
        .accessibility_label(`Cropped preview of ${s.alt}`),
    ],
  });

  const readoutText = `${s.crop.x}, ${s.crop.y} · ${s.crop.width} × ${s.crop.height}`;
  const acceptedBadgeEl = accepted ? buildAcceptedBadge(options.id, t) : null;
  const readoutEl = renderPart({
    ...shared,
    part: instance.part('readout'),
    container: 'row',
    children: [readoutText, acceptedBadgeEl],
  });

  const hostNoteEl = renderPart({
    ...shared,
    part: instance.part('hostNote'),
    children: s.hostNote.length > 0 ? [s.hostNote] : [],
  });

  const previewPaneEl = renderPart({
    ...shared,
    part: instance.part('previewPane'),
    container: 'column',
    children: [previewViewportEl, readoutEl, hostNoteEl],
  });

  const workspaceEl = renderPart({
    ...shared,
    part: instance.part('workspace'),
    container: 'row',
    children: [stageEl, previewPaneEl],
  });

  const actionsDisabled = s.disabled || s.readOnly;
  const footerEl = s.showActions
    ? renderPart({
        ...shared,
        part: instance.part('footer'),
        container: 'row',
        children: [
          renderButton(context, {
            id: `${options.id}-reset`,
            label: 'Reset',
            variant: 'outline',
            density,
            disabled: actionsDisabled,
            onPress: () => {
              instance.api.reset();
            },
          }),
          renderButton(context, {
            id: `${options.id}-accept`,
            label: 'Accept crop',
            variant: 'solid',
            tone: 'accent',
            density,
            disabled: actionsDisabled,
            onPress: () => {
              instance.api.accept();
            },
          }),
        ],
      })
    : null;

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      children: [toolbarEl, workspaceEl, footerEl],
    }) ?? div().id(options.id)
  );
}

function buildAspectControl(
  context: KitRenderContext | undefined,
  env: ReturnType<typeof resolveRenderEnvironment>,
  cropperId: string,
  state: ImageCropperStoreState,
  api: ImageCropperApi,
  density: KitDensity | undefined,
): NativeElement {
  const segOpts = {
    id: `${cropperId}-aspect`,
    ariaLabel: 'Aspect ratio preset',
    defaultValue: state.aspectPreset,
    disabled: state.disabled,
    readOnly: state.readOnly,
    onValueChange: (nextVal: string, details: { source: ChangeSource; cancel: () => void }) => {
      if (!isCropAspectPreset(nextVal)) {
        details.cancel();
        return;
      }
      if (!api.setAspectPreset(nextVal, { reason: 'aspect-preset', source: details.source })) {
        details.cancel();
      }
    },
  };
  const segInst = env.host
    ? env.host.use(segmentedControlPrimitive, segOpts)
    : segmentedControlPrimitive.create(segOpts);
  if (segInst.getState().value !== state.aspectPreset) {
    segInst.store.set({ value: state.aspectPreset });
  }
  return renderSegmentedControl(context, {
    ...segOpts,
    items: ASPECT_PRESET_ITEMS,
    density,
    instance: segInst,
  });
}

function buildMaskBands(
  id: string,
  crop: CropRect,
  sourceW: number,
  sourceH: number,
  t: KitTokens,
): readonly NativeElement[] {
  const zero = t.space.s0;
  const veil = t.colors.veil;
  const cropBottom = crop.y + crop.height;
  const bottomH = Math.max(zero, sourceH - cropBottom);
  const cropRight = crop.x + crop.width;
  const rightW = Math.max(zero, sourceW - cropRight);

  return [
    div().id(`${id}-mask-top`).absolute().left(zero).top(zero).w(sourceW).h(crop.y).bg(veil),
    div()
      .id(`${id}-mask-bottom`)
      .absolute()
      .left(zero)
      .top(cropBottom)
      .w(sourceW)
      .h(bottomH)
      .bg(veil),
    div().id(`${id}-mask-left`).absolute().left(zero).top(crop.y).w(crop.x).h(crop.height).bg(veil),
    div()
      .id(`${id}-mask-right`)
      .absolute()
      .left(cropRight)
      .top(crop.y)
      .w(rightW)
      .h(crop.height)
      .bg(veil),
  ];
}

function buildRuleOfThirdsGrid(id: string, crop: CropRect, t: KitTokens): readonly NativeElement[] {
  const zero = t.space.s0;
  const hairline = t.stroke.hairline;
  const lineColor = t.colors.foreground;
  const lineOpacity = t.opacity.glow;
  const v1X = Math.round(crop.width / 3);
  const v2X = Math.round((crop.width * 2) / 3);
  const h1Y = Math.round(crop.height / 3);
  const h2Y = Math.round((crop.height * 2) / 3);

  return [
    div()
      .id(`${id}-grid-v1`)
      .absolute()
      .left(v1X)
      .top(zero)
      .w(hairline)
      .h(crop.height)
      .bg(lineColor)
      .opacity(lineOpacity),
    div()
      .id(`${id}-grid-v2`)
      .absolute()
      .left(v2X)
      .top(zero)
      .w(hairline)
      .h(crop.height)
      .bg(lineColor)
      .opacity(lineOpacity),
    div()
      .id(`${id}-grid-h1`)
      .absolute()
      .left(zero)
      .top(h1Y)
      .w(crop.width)
      .h(hairline)
      .bg(lineColor)
      .opacity(lineOpacity),
    div()
      .id(`${id}-grid-h2`)
      .absolute()
      .left(zero)
      .top(h2Y)
      .w(crop.width)
      .h(hairline)
      .bg(lineColor)
      .opacity(lineOpacity),
  ];
}

function buildAcceptedBadge(id: string, t: KitTokens): NativeElement {
  return div()
    .id(`${id}-accepted-badge`)
    .px(t.space.s6)
    .py(t.space.s1)
    .bg(t.colors.successSubtle)
    .border(t.stroke.hairline)
    .border_color(t.colors.success)
    .rounded(t.radius.xs)
    .text_size(t.fontSize.nano)
    .font_weight(t.fontWeight.semibold)
    .text_color(t.colors.success)
    .child('Accepted');
}

function resolveCropperState(
  options: ImageCropperOptions,
  prev?: ImageCropperStoreState,
): ImageCropperStoreState {
  const sourceWidth = resolvePositiveInt(options.sourceWidth, DEFAULT_SOURCE_WIDTH);
  const sourceHeight = resolvePositiveInt(options.sourceHeight, DEFAULT_SOURCE_HEIGHT);
  const previewWidth = resolvePositiveInt(options.previewWidth, DEFAULT_PREVIEW_WIDTH);
  const minCropSize = Math.min(
    Math.min(sourceWidth, sourceHeight),
    resolvePositiveInt(options.minCropSize, DEFAULT_MIN_CROP_SIZE),
  );
  const imageSize: ViewportSize = { width: sourceWidth, height: sourceHeight };

  const initialAspectPreset: CropAspectPreset = isCropAspectPreset(options.defaultAspectPreset)
    ? options.defaultAspectPreset
    : (prev?.initialAspectPreset ??
      (isCropAspectPreset(options.aspectPreset) ? options.aspectPreset : 'free'));
  const aspectPreset: CropAspectPreset = isCropAspectPreset(options.aspectPreset)
    ? options.aspectPreset
    : (prev?.aspectPreset ?? initialAspectPreset);

  const clampOpts: CropClampOptions = {
    minWidth: minCropSize,
    minHeight: minCropSize,
    aspectRatio: aspectPresetToRatio(aspectPreset),
  };
  const initialClampOpts: CropClampOptions = {
    minWidth: minCropSize,
    minHeight: minCropSize,
    aspectRatio: aspectPresetToRatio(initialAspectPreset),
  };

  const initialCrop = options.defaultCrop
    ? clampCropRect(options.defaultCrop, imageSize, initialClampOpts)
    : (prev?.initialCrop ?? computeDefaultCrop(imageSize, minCropSize, initialClampOpts));

  const rawCrop = options.crop ?? prev?.crop ?? initialCrop;
  const clampedCrop = clampCropRect(rawCrop, imageSize, clampOpts);
  const crop = prev !== undefined && sameCropRect(prev.crop, clampedCrop) ? prev.crop : clampedCrop;

  const disabled = options.disabled === true;
  const readOnly = options.readOnly === true;
  const acceptedCrop =
    prev !== undefined
      ? prev.acceptedCrop !== null && sameCropRect(prev.acceptedCrop, crop)
        ? prev.acceptedCrop
        : null
      : options.defaultAccepted === true
        ? crop
        : null;

  return {
    src: options.src,
    alt: options.alt,
    sourceWidth,
    sourceHeight,
    previewWidth,
    minCropSize,
    crop,
    initialCrop,
    aspectPreset,
    initialAspectPreset,
    acceptedCrop,
    showAspectControls: options.showAspectControls !== false,
    showActions: options.showActions !== false,
    hostNote: options.hostNote ?? '',
    ariaLabel: options.ariaLabel ?? `Image cropper for ${options.alt}`,
    disabled,
    readOnly,
    drag: disabled || readOnly ? null : (prev?.drag ?? null),
  };
}

function projectCropperPartState(s: ImageCropperStoreState): ImageCropperPartState {
  return {
    disabled: s.disabled,
    readOnly: s.readOnly,
    active: !(s.disabled || s.readOnly) && s.drag !== null,
    selected: isCropAccepted(s),
  };
}

function handleCropKeyDown(
  event: KitKeyEvent,
  state: ImageCropperStoreState,
  api: ImageCropperApi,
): void {
  if (state.disabled || state.readOnly) return;
  const step = event.modifiers.shift ? KEYBOARD_SHIFT_STEP_PX : KEYBOARD_STEP_PX;
  const keyDetails = { source: 'keyboard' as const };

  if (event.modifiers.alt) {
    if (event.key === 'ArrowRight') {
      event.stopPropagation();
      api.resizeBy(step, 0, false, { reason: 'resize-key', ...keyDetails });
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.stopPropagation();
      api.resizeBy(-step, 0, false, { reason: 'resize-key', ...keyDetails });
      return;
    }
    if (event.key === 'ArrowDown') {
      event.stopPropagation();
      api.resizeBy(0, step, false, { reason: 'resize-key', ...keyDetails });
      return;
    }
    if (event.key === 'ArrowUp') {
      event.stopPropagation();
      api.resizeBy(0, -step, false, { reason: 'resize-key', ...keyDetails });
      return;
    }
  }

  switch (event.key) {
    case 'ArrowLeft':
      event.stopPropagation();
      api.nudge(-step, 0, { reason: 'step-key', ...keyDetails });
      return;
    case 'ArrowRight':
      event.stopPropagation();
      api.nudge(step, 0, { reason: 'step-key', ...keyDetails });
      return;
    case 'ArrowUp':
      event.stopPropagation();
      api.nudge(0, -step, { reason: 'step-key', ...keyDetails });
      return;
    case 'ArrowDown':
      event.stopPropagation();
      api.nudge(0, step, { reason: 'step-key', ...keyDetails });
      return;
    case '+':
    case '=':
      event.stopPropagation();
      api.resizeBy(step * 2, step * 2, true, { reason: 'resize-key', ...keyDetails });
      return;
    case '-':
    case '_':
      event.stopPropagation();
      api.resizeBy(-step * 2, -step * 2, true, { reason: 'resize-key', ...keyDetails });
      return;
    case 'Home':
      event.stopPropagation();
      api.reset();
      return;
    case 'Enter':
      event.stopPropagation();
      api.accept();
      return;
    default:
      if (event.keyChar === '+') {
        event.stopPropagation();
        api.resizeBy(step * 2, step * 2, true, { reason: 'resize-key', ...keyDetails });
      } else if (event.keyChar === '-') {
        event.stopPropagation();
        api.resizeBy(-step * 2, -step * 2, true, { reason: 'resize-key', ...keyDetails });
      }
  }
}

function handleMoveDrag(
  phase: 'down' | 'move' | 'up',
  event: KitPointerEvent,
  state: ImageCropperStoreState,
  api: ImageCropperApi,
  store: Store<ImageCropperStoreState>,
): void {
  if (phase === 'up') {
    if (state.drag?.mode === 'move') store.set({ drag: null });
    return;
  }
  if (state.disabled || state.readOnly) return;
  if (phase === 'down') {
    event.stopPropagation();
    store.set({
      drag: { mode: 'move', startX: event.x, startY: event.y, startCrop: api.getCrop() },
    });
    return;
  }
  if (state.drag === null || state.drag.mode !== 'move') return;
  if (event.button !== undefined && event.button !== 'left') {
    store.set({ drag: null });
    return;
  }
  const dx = event.x - state.drag.startX;
  const dy = event.y - state.drag.startY;
  const imageSize: ViewportSize = { width: state.sourceWidth, height: state.sourceHeight };
  const clampOpts: CropClampOptions = {
    minWidth: state.minCropSize,
    minHeight: state.minCropSize,
    aspectRatio: aspectPresetToRatio(api.getAspectPreset()),
  };
  const nudged = nudgeCropRect(state.drag.startCrop, dx, dy, imageSize, clampOpts);
  api.setCrop(nudged, { reason: 'drag', source: 'pointer' });
}

function handleResizeDrag(
  phase: 'down' | 'move' | 'up',
  event: KitPointerEvent,
  state: ImageCropperStoreState,
  api: ImageCropperApi,
  store: Store<ImageCropperStoreState>,
): void {
  if (phase === 'up') {
    if (state.drag?.mode === 'resize') store.set({ drag: null });
    return;
  }
  if (state.disabled || state.readOnly) return;
  if (phase === 'down') {
    event.stopPropagation();
    store.set({
      drag: { mode: 'resize', startX: event.x, startY: event.y, startCrop: api.getCrop() },
    });
    return;
  }
  if (state.drag === null || state.drag.mode !== 'resize') return;
  if (event.button !== undefined && event.button !== 'left') {
    store.set({ drag: null });
    return;
  }
  const dx = event.x - state.drag.startX;
  const dy = event.y - state.drag.startY;
  const start = state.drag.startCrop;
  const imageSize: ViewportSize = { width: state.sourceWidth, height: state.sourceHeight };
  const ratio = aspectPresetToRatio(api.getAspectPreset());
  const maxWFromStart = Math.max(state.minCropSize, state.sourceWidth - start.x);
  const maxHFromStart = Math.max(state.minCropSize, state.sourceHeight - start.y);

  let candW = Math.min(maxWFromStart, start.width + dx);
  let candH = Math.min(maxHFromStart, start.height + dy);
  if (ratio !== null) {
    const widthDriven = Math.abs(dx) >= Math.abs(dy);
    const desiredW = widthDriven ? start.width + dx : (start.height + dy) * ratio;
    candW = Math.min(maxWFromStart, maxHFromStart * ratio, desiredW);
    candH = candW / ratio;
  }

  const next = clampCropRect({ x: start.x, y: start.y, width: candW, height: candH }, imageSize, {
    minWidth: state.minCropSize,
    minHeight: state.minCropSize,
    aspectRatio: ratio,
  });
  api.setCrop(next, { reason: 'resize', source: 'pointer' });
}

function computePreviewMetrics(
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

function computeDefaultCrop(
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

function recenterClampedCrop(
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

function aspectPresetToRatio(preset: CropAspectPreset): number | null {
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

function isCropAspectPreset(value: unknown): value is CropAspectPreset {
  return value === 'free' || value === '1:1' || value === '16:9' || value === '4:3';
}

function sameCropRect(left: CropRect, right: CropRect): boolean {
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}

function isCropAccepted(s: ImageCropperStoreState): boolean {
  return s.acceptedCrop !== null && sameCropRect(s.acceptedCrop, s.crop);
}

function formatCropAttr(crop: CropRect): string {
  return `${crop.x},${crop.y},${crop.width},${crop.height}`;
}

function formatCropFrameAriaLabel(s: ImageCropperStoreState): string {
  return `Crop frame for ${s.alt}: x ${s.crop.x}, y ${s.crop.y}, width ${s.crop.width}, height ${s.crop.height}`;
}

function resolvePositiveInt(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? Math.round(value) : fallback;
}
