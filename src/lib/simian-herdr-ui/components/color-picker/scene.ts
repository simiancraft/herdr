/**
 * Kitchen-sink catalogue scenes for `color-picker`, covering live swatch and
 * editable hex text synchronization with RGB channel sliders and token presets,
 * invalid hex draft validation preserving the last committed swatch, and
 * read-only and disabled inspection across compact and regular densities.
 */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderColorPicker } from './color-picker.ts';

export const COLOR_PICKER_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'color-picker',
  title: 'Color Picker',
  category: 'layers-and-collections',
  summary:
    'Choose and inspect an in-window color with a live swatch alongside an editable hex text value, channel sliders, and token presets.',
  parts: [
    'root',
    'previewRow',
    'swatch',
    'readoutCol',
    'hexField',
    'metaReadout',
    'channels',
    'presets',
    'presetSwatch',
    'error',
    'hostNote',
  ],
  scenes: [
    {
      id: 'color-picker-active',
      title: 'Active Accent Picker with Channels and Presets',
      description:
        'Live swatch preview beside an editable uppercase hex value, RGB channel sliders, and roving-focus token palette swatches.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return renderColorPicker(ctx, {
          id: 'sink-color-active',
          ariaLabel: 'Series accent color',
          defaultValue: tokens.colors.accent,
        });
      },
    },
    {
      id: 'color-picker-invalid-draft',
      title: 'Invalid Hex Draft Validation Feedback',
      description:
        'Preserves the user-typed invalid draft with an assertive error alert without corrupting the last valid committed swatch.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return renderColorPicker(ctx, {
          id: 'sink-color-invalid',
          ariaLabel: 'Validated highlight color',
          defaultValue: tokens.colors.series4,
          defaultDraft: '#12G45Z',
        });
      },
    },
    {
      id: 'color-picker-readonly-disabled',
      title: 'Read-Only Inspection and Disabled Densities',
      description:
        'Compares compact read-only swatch inspection with regular disabled color-picker state.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-color-picker-states')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([
            renderColorPicker(ctx, {
              id: 'sink-color-readonly-compact',
              ariaLabel: 'Read-only status color',
              value: tokens.colors.success,
              readOnly: true,
              density: 'compact',
            }),
            renderColorPicker(ctx, {
              id: 'sink-color-disabled-regular',
              ariaLabel: 'Disabled warning color',
              value: tokens.colors.warning,
              disabled: true,
              density: 'regular',
            }),
          ]);
      },
    },
  ],
};
