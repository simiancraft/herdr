/**
 * Headless `label` primitive and GPUI adapter renderer.
 *
 * Names a control consistently with soft caption ink, normal text wrapping,
 * an optional required indicator separated by a 4px gap, inherited disabled
 * ink without container fading, and an optional pending indicator.
 */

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
import type { KitDensity, KitSize } from '../../skins/contract.ts';

interface LabelApi {
  readonly getText: () => string;
  readonly getForId: () => string | undefined;
  readonly isRequired: () => boolean;
  readonly getRequiredMark: () => string;
  readonly isDisabled: () => boolean;
  readonly isPending: () => boolean;
}

interface LabelOptions extends PrimitiveBaseOptions {
  readonly text: string;
  readonly forId?: string | undefined;
  readonly required?: boolean | undefined;
  readonly requiredMark?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly wrap?: boolean | undefined;
}

interface LabelPartState {
  readonly required: boolean;
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly wrap: boolean;
}

interface LabelStoreState extends LabelPartState {
  readonly text: string;
  readonly forId: string | undefined;
  readonly requiredMark: string;
}

interface LabelRenderOptions extends Omit<LabelOptions, 'id' | 'strict'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: LabelPrimitiveInstance | undefined;
}

export const labelPrimitive = definePrimitive({
  name: 'label',
  options: {
    text: 'string',
    forId: 'string',
    required: 'boolean',
    requiredMark: 'string',
    disabled: 'boolean',
    pending: 'boolean',
    wrap: 'boolean',
  },
  state: (options: LabelOptions): LabelStoreState => buildLabelState(options),
  sync: (options: LabelOptions): Partial<LabelStoreState> => buildLabelState(options),
  api: (context): LabelApi => ({
    getText: () => context.store.get().text,
    getForId: () => context.store.get().forId,
    isRequired: () => context.store.get().required,
    getRequiredMark: () => context.store.get().requiredMark,
    isDisabled: () => context.store.get().disabled,
    isPending: () => context.store.get().pending,
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, LabelPartState>({
      state: projectLabelPartState,
      attrs: (s) => ({
        ...(s.forId !== undefined ? { 'data-for': s.forId } : {}),
        ...(s.required ? { 'data-required': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        ...(s.wrap ? { 'data-wrap': '' } : {}),
      }),
    }),
    caption: slot<BaseSlotProps, LabelPartState>({
      state: projectLabelPartState,
    }),
    required: slot<BaseSlotProps, LabelPartState>({
      role: 'presentation',
      present: (s) => s.required,
      state: projectLabelPartState,
      attrs: () => ({
        'aria-hidden': 'true',
      }),
    }),
    spinner: slot<BaseSlotProps, LabelPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectLabelPartState,
    }),
  }),
});

type LabelPrimitiveInstance = ReturnType<typeof labelPrimitive.create>;

/** Renders a `label` component into a GPUI `NativeElement` using the active skin. */
export function renderLabel(
  context: KitRenderContext | undefined,
  options: LabelRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, size, tooltip, instance: explicitInstance, ...primOpts } = options;
  const instance = mountPrimitive(labelPrimitive, primOpts, env, explicitInstance);
  const snapshot = instance.getState();
  const shared = { instance, context, density, size };

  const captionEl = renderPart({
    ...shared,
    part: instance.part('caption'),
    children: snapshot.text.length > 0 ? [snapshot.text] : [],
  });
  if (captionEl !== null) {
    if (snapshot.wrap) {
      captionEl.whitespace_normal();
    } else {
      captionEl.whitespace_nowrap();
    }
  }

  const requiredEl = renderPart({
    ...shared,
    part: instance.part('required'),
    children: [snapshot.requiredMark],
  });

  const spinnerEl = renderPart({
    ...shared,
    part: instance.part('spinner'),
    pendingIndicator: true,
  });

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'row',
    tooltip,
    children: [captionEl, requiredEl, spinnerEl],
  });
  if (rootEl !== null) {
    rootEl.items_baseline();
    return rootEl;
  }

  return div().id(options.id);
}

function buildLabelState(options: LabelOptions): LabelStoreState {
  const trimmedFor = options.forId?.trim();
  return {
    text: options.text,
    forId: trimmedFor !== undefined && trimmedFor.length > 0 ? trimmedFor : undefined,
    required: options.required === true,
    requiredMark:
      options.requiredMark !== undefined && options.requiredMark.length > 0
        ? options.requiredMark
        : '*',
    disabled: options.disabled === true,
    pending: options.pending === true,
    wrap: options.wrap !== false,
  };
}

function projectLabelPartState(s: LabelStoreState): LabelPartState {
  return {
    required: s.required,
    disabled: s.disabled,
    pending: s.pending,
    wrap: s.wrap,
  };
}
