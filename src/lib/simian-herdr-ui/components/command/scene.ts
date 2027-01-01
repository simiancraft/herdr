/**
 * Kitchen-sink catalogue scenes for `command`, covering grouped Navigation,
 * Telemetry, and Workspace actions with keyboard shortcut hints and live
 * execution feedback, filtered keyword search with a disabled command, and
 * empty zero-match feedback alongside a compact density palette.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderCommand } from './command.ts';
import type { CommandItem } from './command-items.ts';

const PALETTE_COMMANDS: readonly CommandItem[] = [
  {
    id: 'nav-quick-open',
    label: 'Open Quick Switcher',
    group: 'Navigation',
    description: 'Jump directly to any active pane, view, or layout.',
    glyph: '⌘',
    keywords: ['jump', 'switch', 'palette', 'find'],
    shortcutKeys: ['Ctrl', 'K'],
    shortcutJoiner: '+',
  },
  {
    id: 'nav-unit-roster',
    label: 'Jump to Unit Roster',
    group: 'Navigation',
    description: 'Focus the active unit and task roster.',
    glyph: '→',
    keywords: ['roster', 'units', 'list', 'goto'],
    shortcutKeys: ['G', 'U'],
    shortcutJoiner: 'then',
  },
  {
    id: 'telemetry-refresh',
    label: 'Refresh Telemetry Feed',
    group: 'Telemetry',
    description: 'Poll current frame timings, latency, and queue depth.',
    glyph: '↻',
    keywords: ['reload', 'metrics', 'diagnostics', 'stats'],
    shortcutKeys: ['Shift', 'R'],
    shortcutJoiner: '+',
  },
  {
    id: 'telemetry-export',
    label: 'Export Diagnostics Bundle',
    group: 'Telemetry',
    description: 'Archive structured trace logs and metrics for inspection.',
    glyph: '↗',
    keywords: ['diagnostics', 'trace', 'export', 'logs'],
    shortcutKeys: ['Ctrl', 'E'],
    shortcutJoiner: '+',
  },
  {
    id: 'workspace-split',
    label: 'Split Active Pane',
    group: 'Workspace',
    description: 'Open an adjacent column using the active layout split.',
    glyph: '⧉',
    keywords: ['pane', 'column', 'layout', 'window'],
    shortcutKeys: ['Ctrl', '\\'],
    shortcutJoiner: '+',
  },
  {
    id: 'workspace-density',
    label: 'Toggle Compact Density',
    group: 'Workspace',
    description: 'Switch between compact and regular control metrics.',
    glyph: '≡',
    keywords: ['spacing', 'density', 'layout', 'compact'],
  },
];

const FILTERED_COMMANDS: readonly CommandItem[] = [
  {
    id: 'telemetry-heap',
    label: 'Capture Heap Snapshot',
    group: 'Telemetry',
    description: 'Unavailable while diagnostic profiler is paused.',
    glyph: '⊘',
    keywords: ['diagnostics', 'memory', 'heap', 'profile'],
    shortcutKeys: ['Ctrl', 'H'],
    shortcutJoiner: '+',
    disabled: true,
  },
  ...PALETTE_COMMANDS,
];

const COMPACT_COMMANDS: readonly CommandItem[] = [
  {
    id: 'compact-reload',
    label: 'Reload Active View',
    group: 'Navigation',
    glyph: '↻',
    shortcutKeys: ['Shift', 'R'],
    shortcutJoiner: '+',
  },
  {
    id: 'compact-switch',
    label: 'Switch Workspace',
    group: 'Workspace',
    glyph: '⌘',
    shortcutKeys: ['Ctrl', 'K'],
    shortcutJoiner: '+',
  },
  {
    id: 'compact-units',
    label: 'Go to Units',
    group: 'Navigation',
    glyph: '→',
    shortcutKeys: ['G', 'U'],
    shortcutJoiner: 'then',
  },
];

export const COMMAND_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'command',
  title: 'Command',
  category: 'layers-and-collections',
  summary: 'Find and run an action by name with grouped results and keyboard hints.',
  parts: [
    'root',
    'searchBar',
    'searchGlyph',
    'input',
    'clearButton',
    'countReadout',
    'list',
    'group',
    'groupLabel',
    'item',
    'itemGlyph',
    'itemLabel',
    'itemDescription',
    'itemShortcut',
    'empty',
    'footer',
  ],
  scenes: [
    {
      id: 'command-grouped-interactive',
      title: 'Grouped Command Palette',
      description:
        'Interactive palette with Navigation, Telemetry, and Workspace groups, keyboard shortcut hints (Ctrl+K, Shift+R, and G then U), and live execution readout.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCommand(ctx, {
          id: 'sink-command-interactive',
          ariaLabel: 'Workspace command palette',
          listAriaLabel: 'Workspace commands',
          placeholder: 'Search commands by name, group, or keyword...',
          items: PALETTE_COMMANDS,
          focused: true,
          showExecutionReadout: true,
        }),
    },
    {
      id: 'command-filtered-and-disabled',
      title: 'Filtered Query and Disabled Command',
      description:
        'Pre-filtered keyword query narrowing across diagnostics actions while skipping an unavailable disabled command.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderCommand(ctx, {
          id: 'sink-command-filtered',
          ariaLabel: 'Filtered diagnostics commands',
          listAriaLabel: 'Matching commands',
          defaultValue: 'diagnostics',
          items: FILTERED_COMMANDS,
          footerText: 'Active target skips disabled rows automatically.',
        }),
    },
    {
      id: 'command-empty-and-compact',
      title: 'Empty Query and Compact Density',
      description:
        'Zero-match status feedback paired with a compact density palette using tight row heights and shortcut hints.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-command-empty-and-compact')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderCommand(ctx, {
              id: 'sink-command-empty',
              ariaLabel: 'Empty command search',
              listAriaLabel: 'Empty command results',
              defaultValue: 'nonexistent-action',
              items: PALETTE_COMMANDS,
            }),
            renderCommand(ctx, {
              id: 'sink-command-compact',
              ariaLabel: 'Compact command palette',
              listAriaLabel: 'Compact commands',
              density: 'compact',
              items: COMPACT_COMMANDS,
              footerText: 'Compact density · 32px rows',
            }),
          ]);
      },
    },
  ],
};
