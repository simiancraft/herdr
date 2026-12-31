/**
 * Headless `avatar` primitive and GPUI adapter renderer.
 *
 * Identifies a subject with an image or a stable single-initial or glyph
 * fallback inside identical square bounds, with an optional bottom-end status
 * mark and zero row reflow across loaded, broken, and unavailable states.
 */

import { div, image, type NativeElement, svg } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import { type ControllerHandle, createController } from '../../store.ts';

type AvatarShape = 'square' | 'circle';

export interface AvatarApi {
  readonly hasImage: () => boolean;
  readonly isImageFailed: () => boolean;
  readonly markImageFailed: () => void;
  readonly resetImage: () => void;
  readonly getFallbackText: () => string;
}

export type AvatarController = ControllerHandle<AvatarApi>;

export interface AvatarOptions extends PrimitiveBaseOptions {
  readonly src?: string | null | undefined;
  readonly imageFailed?: boolean | undefined;
  readonly name?: string | undefined;
  readonly fallbackText?: string | undefined;
  readonly fallbackIcon?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly statusTone?: KitTone | undefined;
  readonly statusMark?: string | undefined;
  readonly unavailable?: boolean | undefined;
  readonly shape?: AvatarShape | undefined;
  readonly controller?: AvatarController | undefined;
}

export interface AvatarPartState {
  readonly hasImage: boolean;
  readonly imageFailed: boolean;
  readonly hasMark: boolean;
  readonly unavailable: boolean;
  readonly shape: AvatarShape;
}

type AvatarStoreState = Omit<AvatarOptions, 'src' | 'imageFailed' | 'unavailable' | 'shape'> & {
  readonly src: string | null;
  readonly imageFailed: boolean;
  readonly unavailable: boolean;
  readonly shape: AvatarShape;
};

export interface AvatarRenderOptions extends AvatarOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: AvatarPrimitiveInstance | undefined;
}

export const avatarPrimitive = definePrimitive({
  name: 'avatar',
  options: {
    src: 'value',
    imageFailed: 'boolean',
    name: 'string',
    fallbackText: 'string',
    fallbackIcon: 'string',
    ariaLabel: 'string',
    statusTone: 'string',
    statusMark: 'string',
    unavailable: 'boolean',
    shape: 'string',
    controller: 'value',
  },
  state: (options: AvatarOptions): AvatarStoreState => buildStoreState(options),
  sync: buildStoreState,
  api: (context): AvatarApi => ({
    hasImage: () => hasValidImage(context.store.get()),
    isImageFailed: () => context.store.get().imageFailed,
    markImageFailed: () => context.store.set({ imageFailed: true }),
    resetImage: () => context.store.set({ imageFailed: false }),
    getFallbackText: () => resolveFallbackText(context.store.get()),
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, AvatarPartState>({
      role: 'img',
      state: projectAvatarPartState,
      attrs: (s) => {
        const label = s.ariaLabel?.trim() || s.name?.trim() || undefined;
        return {
          ...(label !== undefined ? { 'aria-label': label } : { 'aria-hidden': 'true' }),
          'data-state': s.unavailable ? 'unavailable' : hasValidImage(s) ? 'loaded' : 'fallback',
          'data-shape': s.shape,
          ...(s.unavailable ? { 'data-unavailable': '' } : {}),
          ...(s.imageFailed ? { 'data-image-failed': '' } : {}),
        };
      },
    }),
    image: slot<BaseSlotProps, AvatarPartState>({
      present: hasValidImage,
      state: projectAvatarPartState,
      attrs: (s) => (s.src !== null ? { 'data-src': s.src } : {}),
    }),
    fallback: slot<BaseSlotProps, AvatarPartState>({
      present: (s) => !hasValidImage(s),
      state: projectAvatarPartState,
      attrs: (s) => (s.unavailable ? { 'data-unavailable': '' } : {}),
    }),
    mark: slot<BaseSlotProps, AvatarPartState>({
      role: 'presentation',
      present: (s) => s.statusMark !== undefined || s.statusTone !== undefined,
      state: projectAvatarPartState,
      attrs: (s) => (s.statusTone !== undefined ? { 'data-tone': s.statusTone } : {}),
    }),
  }),
  agent: { actions: ['markImageFailed', 'resetImage'] },
});

type AvatarPrimitiveInstance = ReturnType<typeof avatarPrimitive.create>;

/** Creates an external imperative controller for an `avatar` instance. */
export function createAvatarController(): AvatarController {
  return createController<AvatarApi>();
}

/** Renders an `avatar` component into a GPUI `NativeElement` using the active skin. */
export function renderAvatar(
  context: KitRenderContext | undefined,
  options: AvatarRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(avatarPrimitive, options, env, options.instance);
  const s = instance.getState();
  const shared = {
    instance,
    context,
    container: 'row' as const,
    variant: s.shape,
    density: options.density,
    size: options.size,
    extraStates: s.unavailable ? (['disabled'] as const) : undefined,
  };

  const imagePart = instance.part('image');
  const fallbackPart = instance.part('fallback');
  const rawRoot = instance.part('root');
  const fallbackChild = fallbackPart.present
    ? s.fallbackIcon
      ? svg(s.fallbackIcon).size(
          resolveIconSize(env.tokens, options.size, options.density ?? env.density),
        )
      : resolveFallbackText(s)
    : undefined;

  return (
    renderPart({
      ...shared,
      part: rawRoot.attrs['aria-label'] !== undefined ? rawRoot : { ...rawRoot, role: undefined },
      tooltip: options.tooltip,
      children: [
        renderPart({
          ...shared,
          part: imagePart,
          children: imagePart.present && s.src !== null ? [image(s.src).size_full()] : [],
        }),
        renderPart({
          ...shared,
          part: fallbackPart,
          children: fallbackChild !== undefined ? [fallbackChild] : [],
        }),
        renderPart({
          ...shared,
          tone: s.statusTone,
          part: instance.part('mark'),
          children: s.statusMark ? [s.statusMark] : [],
        }),
      ],
    }) ?? div().id(options.id)
  );
}

function buildStoreState(options: AvatarOptions, current?: AvatarStoreState): AvatarStoreState {
  const src = options.src?.trim() || null;
  const imageFailed =
    options.imageFailed ??
    (current !== undefined && src === current.src ? current.imageFailed : false);
  return {
    ...options,
    src,
    imageFailed,
    unavailable: options.unavailable === true,
    shape: options.shape ?? 'square',
  };
}

function hasValidImage(s: AvatarStoreState): boolean {
  return s.src !== null && !s.imageFailed;
}

function resolveFallbackText(s: AvatarStoreState): string {
  const explicit = s.fallbackText?.trim();
  if (explicit) return explicit;
  const trimmedName = s.name?.trim();
  if (!trimmedName) return '?';
  return (/[\p{L}\p{N}]/u.exec(trimmedName)?.[0] ?? trimmedName.charAt(0)).toUpperCase();
}

function projectAvatarPartState(s: AvatarStoreState): AvatarPartState {
  return {
    hasImage: hasValidImage(s),
    imageFailed: s.imageFailed,
    hasMark: s.statusMark !== undefined || s.statusTone !== undefined,
    unavailable: s.unavailable,
    shape: s.shape,
  };
}

function resolveIconSize(tokens: KitTokens, size?: KitSize, density?: KitDensity): number {
  const bySize = {
    xs: tokens.control.iconXs,
    sm: tokens.control.iconSm,
    md: tokens.control.iconMd,
    lg: tokens.control.iconLg,
  };
  if (size !== undefined) return bySize[size];
  return density === 'compact' ? tokens.density.compact.glyph : tokens.density.regular.glyph;
}
