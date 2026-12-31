/**
 * Kitchen-sink catalogue scenes for `toggle`, covering interactive glyph-only
 * and labelled latched toggles, held vs latched-and-held comparison, focus,
 * disabled on/off, pending, variants, and compact vs regular density.
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderToggle, type ToggleVariant } from './toggle.ts';

const TOGGLE_VARIANTS: readonly ToggleVariant[] = ['quiet', 'outline', 'subtle'];

export const TOGGLE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'toggle',
  title: 'Toggle',
  category: 'basics',
  summary:
    'Two-state latched button with persistent pressed state, icon-only and labelled layouts, quiet, outline, and subtle variants, and Enter and Space activation.',
  parts: ['root', 'glyph', 'label', 'mark', 'spinner'],
  scenes: [
    {
      id: 'toggle-interactive',
      title: 'Interactive Latched Toggles',
      description:
        'Live glyph-only toggles with ariaLabel and glyph + label toggles across quiet, outline, and subtle variants.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-toggle-interactive')
          .gap(tokens.space.s8)
          .items_center()
          .flex_wrap()
          .children([
            renderToggle(ctx, {
              id: 'sink-toggle-icon-off',
              glyphText: '◎',
              ariaLabel: 'Pin inspector',
              tooltip: 'Pin inspector',
              defaultPressed: false,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-icon-on',
              glyphText: '◉',
              ariaLabel: 'Follow output',
              tooltip: 'Follow output',
              defaultPressed: true,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-label-off',
              glyphText: '⊞',
              label: 'Grid',
              defaultPressed: false,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-label-on',
              glyphText: '⚡',
              label: 'Live Sync',
              defaultPressed: true,
            }),
            ...TOGGLE_VARIANTS.map((variant) =>
              renderToggle(ctx, {
                id: `sink-toggle-variant-${variant}`,
                glyphText: '◈',
                label: capitalizeWord(variant),
                variant,
                defaultPressed: variant !== 'quiet',
              }),
            ),
          ]);
      },
    },
    {
      id: 'toggle-states',
      title: 'States & Held Comparison',
      description:
        'Unlatched, held-only, latched, latched-and-held, latched-and-focused, disabled off/on, and pending states.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-toggle-states')
          .gap(tokens.space.s8)
          .items_center()
          .flex_wrap()
          .children([
            renderToggle(ctx, {
              id: 'sink-toggle-unlatched',
              glyphText: '○',
              label: 'Unlatched',
              pressed: false,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-held',
              glyphText: '○',
              label: 'Held Only',
              pressed: false,
              held: true,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-latched',
              glyphText: '●',
              label: 'Latched',
              pressed: true,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-latched-held',
              glyphText: '●',
              label: 'Latched + Held',
              pressed: true,
              held: true,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-latched-focused',
              glyphText: '●',
              label: 'Latched + Focused',
              pressed: true,
              focused: true,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-disabled-off',
              glyphText: '○',
              label: 'Disabled (Off)',
              pressed: false,
              disabled: true,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-disabled-on',
              glyphText: '●',
              label: 'Disabled (On)',
              pressed: true,
              disabled: true,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-focusable-disabled',
              glyphText: '●',
              label: 'Disabled (Focusable)',
              pressed: true,
              disabled: true,
              focusableWhenDisabled: true,
              tooltip: 'Locked by workspace policy',
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-pending',
              glyphText: '●',
              label: 'Pending',
              pressed: true,
              pending: true,
            }),
          ]);
      },
    },
    {
      id: 'toggle-density',
      title: 'Compact vs Regular Density',
      description: 'Square 28px compact and 32px regular icon-only hits alongside labelled pairs.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-toggle-density')
          .gap(tokens.space.s8)
          .items_center()
          .flex_wrap()
          .children([
            renderToggle(ctx, {
              id: 'sink-toggle-compact-icon-off',
              glyphText: '◎',
              ariaLabel: 'Compact off',
              density: 'compact',
              defaultPressed: false,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-compact-icon-on',
              glyphText: '◉',
              ariaLabel: 'Compact on',
              density: 'compact',
              defaultPressed: true,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-compact-label',
              glyphText: '◈',
              label: 'Compact',
              density: 'compact',
              defaultPressed: true,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-regular-icon-off',
              glyphText: '◎',
              ariaLabel: 'Regular off',
              density: 'regular',
              defaultPressed: false,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-regular-icon-on',
              glyphText: '◉',
              ariaLabel: 'Regular on',
              density: 'regular',
              defaultPressed: true,
            }),
            renderToggle(ctx, {
              id: 'sink-toggle-regular-label',
              glyphText: '◈',
              label: 'Regular',
              density: 'regular',
              defaultPressed: true,
            }),
          ]);
      },
    },
  ],
};

function capitalizeWord(word: string): string {
  return word.length === 0 ? word : `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
}
