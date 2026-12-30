/**
 * Kitchen-sink catalogue scenes for `button`, covering every variant, tone,
 * size, interaction state, adornment slot, and live press behavior.
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitSize, KitTone } from '../../skins/contract.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type ButtonVariant, renderButton } from './button.ts';

const BUTTON_VARIANTS: readonly ButtonVariant[] = [
  'default',
  'solid',
  'outline',
  'subtle',
  'ghost',
  'danger',
];

const BUTTON_TONES: readonly KitTone[] = [
  'neutral',
  'accent',
  'info',
  'success',
  'warning',
  'danger',
];

const BUTTON_SIZES: readonly KitSize[] = ['xs', 'sm', 'md', 'lg'];

export const BUTTON_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'button',
  title: 'Button',
  category: 'basics',
  summary:
    'Focusable action trigger supporting synchronous and asynchronous press handlers, variants, semantic tones, sizes, and adornments.',
  parts: ['root', 'leading', 'label', 'trailing', 'spinner'],
  scenes: [
    {
      id: 'button-variants',
      title: 'Variants',
      description: 'All six visual variants under the neutral skin.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-button-variants')
          .gap(tokens.space.s8)
          .items_center()
          .flex_wrap()
          .children(
            BUTTON_VARIANTS.map((variant) =>
              renderButton(ctx, {
                id: `sink-btn-variant-${variant}`,
                label: capitalizeWord(variant),
                variant,
              }),
            ),
          );
      },
    },
    {
      id: 'button-tones',
      title: 'Semantic Tones',
      description: 'Outline and solid buttons across all semantic tones.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-button-tones')
          .gap(tokens.space.s8)
          .items_center()
          .flex_wrap()
          .children(
            BUTTON_TONES.map((tone) =>
              renderButton(ctx, {
                id: `sink-btn-tone-${tone}`,
                label: capitalizeWord(tone),
                variant: 'outline',
                tone,
              }),
            ),
          );
      },
    },
    {
      id: 'button-sizes',
      title: 'Sizes & Adornments',
      description:
        'Extra-small through large control heights, leading/trailing slots, and icon-only.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-button-sizes')
          .gap(tokens.space.s8)
          .items_center()
          .flex_wrap()
          .children([
            ...BUTTON_SIZES.map((size) =>
              renderButton(ctx, {
                id: `sink-btn-size-${size}`,
                label: `Size ${size.toUpperCase()}`,
                size,
              }),
            ),
            renderButton(ctx, {
              id: 'sink-btn-adorned',
              label: 'Deploy',
              leadingText: '▶',
              trailingText: '⌘Enter',
              variant: 'solid',
              tone: 'accent',
            }),
            renderButton(ctx, {
              id: 'sink-btn-icon-only',
              leadingText: '✕',
              ariaLabel: 'Dismiss panel',
              tooltip: 'Dismiss panel',
              variant: 'ghost',
              density: 'compact',
            }),
            renderButton(ctx, {
              id: 'sink-btn-compact-verb',
              label: 'Compact',
              leadingText: '●',
              density: 'compact',
            }),
            renderButton(ctx, {
              id: 'sink-btn-regular-verb',
              label: 'Regular',
              leadingText: '●',
              density: 'regular',
            }),
          ]);
      },
    },
    {
      id: 'button-states',
      title: 'States & Live Press',
      description:
        'Resting, selected, keyboard-focused, disabled, focusable-when-disabled, and interactive press tracking.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens, host } = resolveRenderEnvironment(ctx);
        const liveInst = host?.getInstance('button', 'sink-btn-live');
        const liveCount =
          (liveInst?.getState() as { pressCount?: number } | undefined)?.pressCount ?? 0;

        return h_flex()
          .id('scene-button-states')
          .gap(tokens.space.s8)
          .items_center()
          .flex_wrap()
          .children([
            renderButton(ctx, {
              id: 'sink-btn-live',
              label: `Press me (${liveCount})`,
              variant: 'solid',
              tone: 'accent',
            }),
            renderButton(ctx, {
              id: 'sink-btn-selected',
              label: 'Selected',
              selected: true,
            }),
            renderButton(ctx, {
              id: 'sink-btn-focused',
              label: 'Focused',
              focused: true,
            }),
            renderButton(ctx, {
              id: 'sink-btn-disabled',
              label: 'Disabled',
              disabled: true,
            }),
            renderButton(ctx, {
              id: 'sink-btn-focusable-disabled',
              label: 'Disabled (Focusable)',
              disabled: true,
              focusableWhenDisabled: true,
              tooltip: 'Requires active connection',
            }),
          ]);
      },
    },
  ],
};

function capitalizeWord(word: string): string {
  return word.length === 0 ? word : `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
}
