/**
 * Kitchen-sink catalogue scenes for `select`, covering collapsed committed
 * value versus placeholder and an open grouped option popup with uncommitted
 * keyboard highlight, clearable, invalid, read-only, and disabled states, and
 * compact versus regular density closed-set selectors.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { ListboxOption } from '../listbox/listbox.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderSelect } from './select.ts';

const REGION_OPTIONS: readonly ListboxOption[] = [
  {
    value: 'us-east',
    label: 'US East (Virginia)',
    description: 'Primary low-latency cluster.',
    meta: '12 ms',
    glyphText: '●',
    group: 'Americas',
  },
  {
    value: 'us-west',
    label: 'US West (Oregon)',
    description: 'Secondary Pacific cluster.',
    meta: '38 ms',
    glyphText: '◆',
    group: 'Americas',
  },
  {
    value: 'eu-central',
    label: 'EU Central (Frankfurt)',
    description: 'Active keyboard target highlighted without committing.',
    meta: '74 ms',
    glyphText: '▲',
    group: 'Europe',
    focused: true,
  },
  {
    value: 'ap-south',
    label: 'AP South (Maintenance)',
    description: 'Temporarily unavailable region.',
    meta: 'Offline',
    glyphText: '○',
    group: 'Asia-Pacific',
    disabled: true,
  },
];

const CHANNEL_OPTIONS: readonly ListboxOption[] = [
  { value: 'stable', label: 'Stable Release', glyphText: '✓', meta: 'v2.4' },
  { value: 'beta', label: 'Beta Channel', glyphText: '◈', meta: 'v2.5-rc1' },
  { value: 'nightly', label: 'Nightly Build', glyphText: '⚡', meta: 'main' },
];

export const SELECT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'select',
  title: 'Select',
  category: 'layers-and-collections',
  summary: 'Choose a value from a closed set and show the committed value when collapsed.',
  parts: [
    'root',
    'controlRow',
    'trigger',
    'valueGlyph',
    'valueText',
    'indicator',
    'clearButton',
    'surface',
    'status',
  ],
  scenes: [
    {
      id: 'select-collapsed-and-open',
      title: 'Collapsed Value, Placeholder, and Open Grouped Popup',
      description:
        'Compares a collapsed committed selector, an uncommitted placeholder selector, and an open grouped popup where keyboard highlight stays distinct from the committed choice.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-select-collapsed-open')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderSelect(ctx, {
              id: 'sink-select-committed',
              ariaLabel: 'Committed deployment region',
              defaultValue: 'us-east',
              options: REGION_OPTIONS,
            }),
            renderSelect(ctx, {
              id: 'sink-select-placeholder',
              ariaLabel: 'Unassigned deployment region',
              placeholder: 'Choose a deployment region…',
              options: REGION_OPTIONS,
            }),
            renderSelect(ctx, {
              id: 'sink-select-open-grouped',
              ariaLabel: 'Open deployment region picker',
              defaultOpen: true,
              anchor: 'left_center',
              defaultValue: 'us-east',
              defaultHighlightedKey: 'eu-central',
              options: REGION_OPTIONS,
            }),
          ]);
      },
    },
    {
      id: 'select-validation-and-guards',
      title: 'Clearable, Invalid, Read-Only, and Disabled States',
      description:
        'Shows sibling clear control, invalid border with alert message, locked read-only display, and non-interactive disabled styling.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-select-states')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderSelect(ctx, {
              id: 'sink-select-clearable',
              ariaLabel: 'Clearable release channel',
              defaultValue: 'beta',
              clearable: true,
              options: CHANNEL_OPTIONS,
            }),
            renderSelect(ctx, {
              id: 'sink-select-invalid',
              ariaLabel: 'Required release channel',
              placeholder: 'Select a required channel',
              required: true,
              invalid: true,
              invalidMessage: 'A release channel is required before scheduling.',
              options: CHANNEL_OPTIONS,
            }),
            renderSelect(ctx, {
              id: 'sink-select-readonly',
              ariaLabel: 'Read-only release channel',
              defaultValue: 'stable',
              clearable: true,
              readOnly: true,
              options: CHANNEL_OPTIONS,
            }),
            renderSelect(ctx, {
              id: 'sink-select-disabled',
              ariaLabel: 'Disabled release channel',
              defaultValue: 'nightly',
              clearable: true,
              disabled: true,
              options: CHANNEL_OPTIONS,
            }),
          ]);
      },
    },
    {
      id: 'select-density-comparison',
      title: 'Compact vs. Regular Density',
      description:
        'Contrasts compact and regular closed-set selector footprints with matching clear actions.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-select-density')
          .gap(tokens.space.s10)
          .w_full()
          .children([
            renderSelect(ctx, {
              id: 'sink-select-regular',
              ariaLabel: 'Regular density channel',
              density: 'regular',
              defaultValue: 'stable',
              clearable: true,
              options: CHANNEL_OPTIONS,
            }),
            renderSelect(ctx, {
              id: 'sink-select-compact',
              ariaLabel: 'Compact density channel',
              density: 'compact',
              defaultValue: 'beta',
              clearable: true,
              options: CHANNEL_OPTIONS,
            }),
          ]);
      },
    },
  ],
};
