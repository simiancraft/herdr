/**
 * Headless `skeleton` primitive and GPUI adapter renderer.
 *
 * Reserves eventual row or card geometry (image box, title line, and value line)
 * using static rule-filled placeholders on a plate surface with zero shimmer.
 * Swapping between `loading` and `loaded` preserves outer box height so
 * neighboring controls never move, and `empty` never renders a skeleton.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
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
import type { KitDensity } from '../../skins/contract.ts';
import { type ControllerHandle, createController } from '../../store.ts';

type SkeletonStatus = 'loading' | 'loaded' | 'empty';
type SkeletonVariant = 'row' | 'card';

interface SkeletonOptions extends PrimitiveBaseOptions {
  readonly status?: SkeletonStatus | undefined;
  readonly defaultStatus?: SkeletonStatus | undefined;
  readonly showImage?: boolean | undefined;
  readonly showTitle?: boolean | undefined;
  readonly showValue?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly controller?: SkeletonController | undefined;
}

interface SkeletonPartState {
  readonly status: SkeletonStatus;
  readonly busy: boolean;
  readonly disabled: boolean;
  readonly showImage: boolean;
  readonly showTitle: boolean;
  readonly showValue: boolean;
}

interface SkeletonStoreState extends SkeletonPartState {
  readonly ariaLabel: string;
}

interface SkeletonApi {
  readonly getStatus: () => SkeletonStatus;
  readonly isLoading: () => boolean;
  readonly setStatus: (next: SkeletonStatus) => void;
}

export type SkeletonController = ControllerHandle<SkeletonApi>;

interface SkeletonRenderOptions extends Omit<SkeletonOptions, 'id'> {
  readonly id: string;
  readonly variant?: SkeletonVariant | undefined;
  readonly density?: KitDensity | undefined;
  readonly loadedImage?: NativeElement | string | undefined;
  readonly loadedTitle?: string | undefined;
  readonly loadedValue?: string | undefined;
  readonly emptyLabel?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: SkeletonPrimitiveInstance | undefined;
}

export const skeletonPrimitive = definePrimitive({
  name: 'skeleton',
  options: {
    status: 'string',
    defaultStatus: 'string',
    showImage: 'boolean',
    showTitle: 'boolean',
    showValue: 'boolean',
    disabled: 'boolean',
    ariaLabel: 'string',
    controller: 'value',
  },
  state: (options: SkeletonOptions): SkeletonStoreState =>
    buildSkeletonState(options, options.status ?? options.defaultStatus ?? 'loading'),
  controlled: ['status'],
  sync: (options: SkeletonOptions, prev: SkeletonStoreState): Partial<SkeletonStoreState> =>
    buildSkeletonState(options, options.status ?? prev.status),
  api: (context): SkeletonApi => ({
    getStatus: () => context.store.get().status,
    isLoading: () => context.store.get().status === 'loading',
    setStatus: (next: SkeletonStatus) => {
      if (context.isControlled('status')) return;
      context.store.set({ status: next, busy: next === 'loading' });
    },
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, SkeletonPartState>({
      role: 'status',
      state: projectSkeletonPartState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        ...(s.status === 'loading' ? { 'aria-busy': 'true' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        'data-state': s.status,
      }),
    }),
    image: slot<BaseSlotProps, SkeletonPartState>({
      role: 'presentation',
      present: (s) => s.status !== 'empty' && s.showImage,
      state: projectSkeletonPartState,
      attrs: (s) => ({ 'data-state': s.status }),
    }),
    title: slot<BaseSlotProps, SkeletonPartState>({
      present: (s) => s.status !== 'empty' && s.showTitle,
      state: projectSkeletonPartState,
      attrs: (s) => ({ 'data-state': s.status }),
    }),
    value: slot<BaseSlotProps, SkeletonPartState>({
      present: (s) => s.status !== 'empty' && s.showValue,
      state: projectSkeletonPartState,
      attrs: (s) => ({ 'data-state': s.status }),
    }),
    empty: slot<BaseSlotProps, SkeletonPartState>({
      present: (s) => s.status === 'empty',
      state: projectSkeletonPartState,
      attrs: () => ({ 'data-state': 'empty' }),
    }),
  }),
  agent: {
    actions: ['setStatus'],
  },
});

type SkeletonPrimitiveInstance = ReturnType<typeof skeletonPrimitive.create>;

/** Creates an external imperative controller for a `skeleton` instance. */
export function createSkeletonController(): SkeletonController {
  return createController<SkeletonApi>();
}

/** Renders a `skeleton` component into a GPUI `NativeElement` using the active skin. */
export function renderSkeleton(
  context: KitRenderContext | undefined,
  options: SkeletonRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    variant,
    density,
    loadedImage,
    loadedTitle,
    loadedValue,
    emptyLabel,
    tooltip,
    instance: explicitInstance,
    ...primOpts
  } = options;
  const instance = mountPrimitive(skeletonPrimitive, primOpts, env, explicitInstance);
  const s = instance.getState();
  const shared = {
    instance,
    context,
    variant: variant ?? 'row',
    density,
  };

  const imageEl = renderPart({
    ...shared,
    part: instance.part('image'),
    container: 'row',
    children: s.status === 'loaded' && loadedImage !== undefined ? [loadedImage] : [],
  });
  const titleEl = renderPart({
    ...shared,
    part: instance.part('title'),
    children: s.status === 'loaded' && loadedTitle !== undefined ? [loadedTitle] : [],
  });
  const valueEl = renderPart({
    ...shared,
    part: instance.part('value'),
    children: s.status === 'loaded' && loadedValue !== undefined ? [loadedValue] : [],
  });
  const emptyEl = renderPart({
    ...shared,
    part: instance.part('empty'),
    children: [emptyLabel ?? 'No records'],
  });

  const textStack =
    titleEl !== null || valueEl !== null
      ? v_flex()
          .gap(env.tokens.space.s4)
          .flex_1()
          .min_w(env.tokens.space.s0)
          .children([titleEl, valueEl].filter((n): n is NativeElement => n !== null))
      : null;

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'row',
    tooltip,
    children: s.status === 'empty' ? [emptyEl] : [imageEl, textStack],
  });

  return rootEl ?? div().id(options.id);
}

function buildSkeletonState(options: SkeletonOptions, status: SkeletonStatus): SkeletonStoreState {
  return {
    status,
    busy: status === 'loading',
    disabled: options.disabled === true,
    showImage: options.showImage !== false,
    showTitle: options.showTitle !== false,
    showValue: options.showValue !== false,
    ariaLabel:
      options.ariaLabel ??
      (status === 'loading' ? 'Loading content' : status === 'empty' ? 'Empty' : 'Loaded content'),
  };
}

function projectSkeletonPartState(s: SkeletonStoreState): SkeletonPartState {
  return {
    status: s.status,
    busy: s.busy,
    disabled: s.disabled,
    showImage: s.showImage,
    showTitle: s.showTitle,
    showValue: s.showValue,
  };
}
