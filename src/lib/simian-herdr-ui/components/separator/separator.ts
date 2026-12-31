/**
 * Headless `separator` primitive and GPUI adapter renderer.
 *
 * Divides groups horizontally or vertically with a single hairline rule,
 * supports density-aware axis insets, optional inline soft captions that break
 * the rule cleanly without doubling lines, and decorative vs semantic ARIA.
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
import type { KitDensity } from '../../skins/contract.ts';

type SeparatorOrientation = 'horizontal' | 'vertical';

interface SeparatorApi {
  readonly getOrientation: () => SeparatorOrientation;
  readonly isDecorative: () => boolean;
  readonly isInset: () => boolean;
  readonly getCaption: () => string;
}

export interface SeparatorOptions extends PrimitiveBaseOptions {
  readonly orientation?: SeparatorOrientation | undefined;
  readonly decorative?: boolean | undefined;
  readonly caption?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly inset?: boolean | undefined;
}

export interface SeparatorPartState {
  readonly orientation: SeparatorOrientation;
  readonly decorative: boolean;
  readonly inset: boolean;
  readonly hasCaption: boolean;
}

interface SeparatorStoreState {
  readonly orientation: SeparatorOrientation;
  readonly decorative: boolean;
  readonly caption: string;
  readonly ariaLabel: string | undefined;
  readonly inset: boolean;
}

export interface SeparatorRenderOptions extends SeparatorOptions {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly instance?: SeparatorPrimitiveInstance | undefined;
}

export const separatorPrimitive = definePrimitive({
  name: 'separator',
  options: {
    orientation: 'string',
    decorative: 'boolean',
    caption: 'string',
    ariaLabel: 'string',
    inset: 'boolean',
  },
  state: (options: SeparatorOptions): SeparatorStoreState => buildSeparatorState(options),
  sync: (options: SeparatorOptions): Partial<SeparatorStoreState> => buildSeparatorState(options),
  api: (context): SeparatorApi => ({
    getOrientation: () => context.store.get().orientation,
    isDecorative: () => context.store.get().decorative,
    isInset: () => context.store.get().inset,
    getCaption: () => context.store.get().caption,
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, SeparatorPartState>({
      role: 'separator',
      state: projectSeparatorPartState,
      attrs: (s) => {
        const semanticLabel = s.ariaLabel ?? (s.caption.length > 0 ? s.caption : undefined);
        return {
          'aria-orientation': s.orientation,
          ...(s.decorative
            ? { 'aria-hidden': 'true', 'data-decorative': '' }
            : semanticLabel !== undefined && semanticLabel.length > 0
              ? { 'aria-label': semanticLabel }
              : {}),
          'data-orientation': s.orientation,
          ...(s.inset ? { 'data-inset': '' } : {}),
          ...(s.caption.length > 0 ? { 'data-captioned': '' } : {}),
        };
      },
    }),
    leadingRule: slot<BaseSlotProps, SeparatorPartState>({
      role: 'presentation',
      state: projectSeparatorPartState,
      attrs: (s) => ({ 'data-orientation': s.orientation }),
    }),
    caption: slot<BaseSlotProps, SeparatorPartState>({
      present: (s) => s.caption.length > 0,
      state: projectSeparatorPartState,
    }),
    trailingRule: slot<BaseSlotProps, SeparatorPartState>({
      role: 'presentation',
      present: (s) => s.caption.length > 0,
      state: projectSeparatorPartState,
      attrs: (s) => ({ 'data-orientation': s.orientation }),
    }),
  }),
});

type SeparatorPrimitiveInstance = ReturnType<typeof separatorPrimitive.create>;

/** Renders a `separator` component into a GPUI `NativeElement` using the active skin. */
export function renderSeparator(
  context: KitRenderContext | undefined,
  options: SeparatorRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(separatorPrimitive, options, env, options.instance);
  const snapshot = instance.getState();
  const effectiveDensity: KitDensity = options.density ?? env.density ?? 'regular';
  const rootVariant = snapshot.inset
    ? `${snapshot.orientation}-inset-${effectiveDensity}`
    : snapshot.orientation;
  const shared = { instance, context, density: effectiveDensity };

  const leadingRuleEl = renderPart({
    ...shared,
    part: instance.part('leadingRule'),
    variant: snapshot.orientation,
  });
  const captionEl = renderPart({
    ...shared,
    part: instance.part('caption'),
    children: snapshot.caption.length > 0 ? [snapshot.caption] : [],
  });
  const trailingRuleEl = renderPart({
    ...shared,
    part: instance.part('trailingRule'),
    variant: snapshot.orientation,
  });
  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: snapshot.orientation === 'vertical' ? 'column' : 'row',
    variant: rootVariant,
    children: [leadingRuleEl, captionEl, trailingRuleEl],
  });

  return rootEl ?? div().id(options.id);
}

function buildSeparatorState(options: SeparatorOptions): SeparatorStoreState {
  return {
    orientation: options.orientation ?? 'horizontal',
    decorative: options.decorative ?? true,
    caption: options.caption !== undefined ? options.caption.trim() : '',
    ariaLabel: options.ariaLabel,
    inset: options.inset === true,
  };
}

function projectSeparatorPartState(s: SeparatorStoreState): SeparatorPartState {
  return {
    orientation: s.orientation,
    decorative: s.decorative,
    inset: s.inset,
    hasCaption: s.caption.length > 0,
  };
}
