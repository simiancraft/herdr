/**
 * Kitchen-sink catalogue scenes for `combobox`, covering open live filtering
 * with a distinct committed choice readout, zero-match query protection with
 * Escape revert, and clearable, disabled, and read-only states across compact
 * and regular densities.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type ComboboxOption, renderCombobox } from './combobox.ts';

const ROUTING_OPTIONS: readonly ComboboxOption[] = [
  {
    value: 'aurora-hub',
    label: 'Aurora Hub',
    description: 'Primary orbital command nexus.',
    meta: '8 ms',
    group: 'Core Stations',
  },
  {
    value: 'borealis-relay',
    label: 'Borealis Relay',
    description: 'Northern uplink bridge for live packets.',
    meta: '14 ms',
    group: 'Relays',
  },
  {
    value: 'cygnus-relay',
    label: 'Cygnus Relay',
    description: 'Secondary downlink repeater in outer orbit.',
    meta: '22 ms',
    group: 'Relays',
  },
  {
    value: 'draco-relay',
    label: 'Draco Relay',
    description: 'Maintenance lockout prevents routing here.',
    meta: 'Offline',
    group: 'Relays',
    disabled: true,
  },
  {
    value: 'vega-dock',
    label: 'Vega Dock',
    description: 'Deep-space freight staging berth.',
    meta: '39 ms',
    group: 'Core Stations',
  },
];

export const COMBOBOX_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'combobox',
  title: 'Combobox',
  category: 'layers-and-collections',
  summary:
    'Filter a popup collection and commit a selected option. Keep the typed query distinct from the chosen value.',
  parts: [
    'root',
    'committedReadout',
    'control',
    'editor',
    'clearButton',
    'toggleButton',
    'surface',
    'list',
    'groupLabel',
    'option',
    'indicator',
    'optionLabel',
    'optionDescription',
    'optionMeta',
    'empty',
  ],
  scenes: [
    {
      id: 'combobox-open-filtered',
      title: 'Open Filtered Query vs Committed Choice',
      description:
        'Typing "rel" filters the popup options while keeping the previously committed value (Aurora Hub) visibly distinct until an option is committed.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCombobox(ctx, {
          id: 'sink-combobox-filtered',
          ariaLabel: 'Routing destination',
          placeholder: 'Filter destinations...',
          defaultValue: 'aurora-hub',
          defaultInputValue: 'rel',
          defaultOpen: true,
          anchor: 'left_center',
          defaultHighlightedKey: 'borealis-relay',
          focused: true,
          clearable: true,
          options: ROUTING_OPTIONS,
        }),
    },
    {
      id: 'combobox-zero-match-escape',
      title: 'Zero-Match Query and Escape Revert',
      description:
        'A non-matching query ("zzz") renders an explicit empty status without corrupting the committed choice, and pressing Escape discards the query.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCombobox(ctx, {
          id: 'sink-combobox-empty',
          ariaLabel: 'Fallback destination',
          placeholder: 'Filter destinations...',
          defaultValue: 'aurora-hub',
          defaultInputValue: 'zzz',
          defaultOpen: false,
          focused: false,
          options: ROUTING_OPTIONS,
        }),
    },
    {
      id: 'combobox-states-densities',
      title: 'Clearable, Read-Only, and Disabled States',
      description:
        'Clearable regular combobox alongside compact read-only and disabled combobox states.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-combobox-states')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderCombobox(ctx, {
              id: 'sink-combobox-clearable',
              ariaLabel: 'Clearable destination',
              defaultValue: 'aurora-hub',
              clearable: true,
              density: 'regular',
              options: ROUTING_OPTIONS,
            }),
            renderCombobox(ctx, {
              id: 'sink-combobox-readonly',
              ariaLabel: 'Read-only destination',
              defaultValue: 'borealis-relay',
              readOnly: true,
              clearable: true,
              density: 'compact',
              options: ROUTING_OPTIONS,
            }),
            renderCombobox(ctx, {
              id: 'sink-combobox-disabled',
              ariaLabel: 'Disabled destination',
              defaultValue: 'vega-dock',
              disabled: true,
              clearable: true,
              density: 'compact',
              options: ROUTING_OPTIONS,
            }),
          ]);
      },
    },
  ],
};
