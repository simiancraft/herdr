/**
 * Kitchen-sink catalogue scenes for `listbox`, covering single-select focus
 * versus committed selection, multi-select checklists with descriptions,
 * trailing counts, and disabled rows, and an empty filtered collection state.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type ListboxOption, renderListbox } from './listbox.ts';

const SECTOR_OPTIONS: readonly ListboxOption[] = [
  {
    value: 'sector-aurora',
    label: 'Aurora Relay',
    description: 'Committed choice with a 2px accent edge rule and check mark.',
    meta: '12 ms',
    group: 'Core Sectors',
  },
  {
    value: 'sector-borealis',
    label: 'Borealis Dock',
    description: 'Idle unselected option at rest.',
    meta: '24 ms',
    group: 'Core Sectors',
  },
  {
    value: 'sector-cygnus',
    label: 'Cygnus Gate',
    description: 'Active keyboard target highlighted without committing selection.',
    meta: '31 ms',
    group: 'Outer Sectors',
    focused: true,
  },
  {
    value: 'sector-draco',
    label: 'Draco Outpost',
    description: 'Unavailable sector skipped by roving focus and typeahead.',
    meta: 'Offline',
    group: 'Outer Sectors',
    disabled: true,
  },
];

const CHECKLIST_OPTIONS: readonly ListboxOption[] = [
  {
    value: 'feed-metrics',
    label: 'Runtime Metrics',
    description: 'Frame timings, memory pressure, and queue depth.',
    meta: '42',
    glyphText: '●',
  },
  {
    value: 'feed-events',
    label: 'Audit Events',
    description: 'State changes, command invocations, and permissions.',
    meta: '18',
    glyphText: '◆',
  },
  {
    value: 'feed-traces',
    label: 'Trace Spans',
    description: 'Detailed span capture disabled while sampling is off.',
    meta: '0',
    glyphText: '○',
    disabled: true,
  },
  {
    value: 'feed-alerts',
    label: 'Health Alerts',
    description: 'Threshold breaches and recovery notices.',
    meta: '3',
    glyphText: '▲',
  },
];

export const LISTBOX_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'listbox',
  title: 'Listbox',
  category: 'layers-and-collections',
  summary:
    'Select from a visible collection and distinguish the current keyboard target from the committed choice.',
  parts: [
    'root',
    'groupLabel',
    'option',
    'indicator',
    'glyph',
    'label',
    'description',
    'meta',
    'empty',
  ],
  scenes: [
    {
      id: 'listbox-single-sector',
      title: 'Single-Select Sector Collection',
      description:
        'Committed cyan-edged choice (Aurora Relay) stays distinct from the active focused keyboard target (Cygnus Gate).',
      render: (ctx: KitRenderContext): NativeElement =>
        renderListbox(ctx, {
          id: 'sink-listbox-sectors',
          ariaLabel: 'Relay sectors',
          defaultSelectedKeys: ['sector-aurora'],
          defaultHighlightedKey: 'sector-cygnus',
          options: SECTOR_OPTIONS,
        }),
    },
    {
      id: 'listbox-multi-checklist',
      title: 'Multi-Select Checklist',
      description:
        'Multi-select options with descriptions, trailing counts, disabled rows, and compact density comparison.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-listbox-multi')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderListbox(ctx, {
              id: 'sink-listbox-checklist',
              ariaLabel: 'Telemetry feeds',
              mode: 'multiple',
              defaultSelectedKeys: ['feed-metrics', 'feed-alerts'],
              options: CHECKLIST_OPTIONS,
            }),
            renderListbox(ctx, {
              id: 'sink-listbox-checklist-compact',
              ariaLabel: 'Compact telemetry feeds',
              mode: 'multiple',
              density: 'compact',
              defaultSelectedKeys: ['feed-events'],
              options: CHECKLIST_OPTIONS,
            }),
          ]);
      },
    },
    {
      id: 'listbox-empty-collection',
      title: 'Empty Filtered Collection',
      description: 'Displays a polite status message when no options match the active filter.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderListbox(ctx, {
          id: 'sink-listbox-empty',
          ariaLabel: 'Filtered sectors',
          options: [],
          emptyLabel: 'No matching sectors in current view.',
        }),
    },
  ],
};
