/**
 * Kitchen-sink catalogue scenes for `menu`, covering grouped command actions
 * with shortcuts, unavailable states, and destructive tone; view preferences
 * with checkbox toggles and mutually exclusive radio sort options; and a
 * compact density context menu.
 */

import type { NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type MenuItem, renderMenu } from './menu.ts';

const COMMAND_MENU_ITEMS: readonly MenuItem[] = [
  { id: 'lbl-session', kind: 'label', label: 'Session' },
  {
    id: 'reload',
    label: 'Reload view',
    glyph: '↻',
    shortcutKeys: ['Ctrl', 'R'],
  },
  {
    id: 'duplicate',
    label: 'Duplicate pane',
    glyph: '⧉',
    shortcutKeys: ['Shift', 'D'],
  },
  {
    id: 'export',
    label: 'Export snapshot',
    glyph: '↗',
    shortcutKeys: ['Ctrl', 'E'],
    disabled: true,
    tooltip: 'Unavailable until recording completes',
  },
  { id: 'sep-danger', kind: 'separator' },
  { id: 'lbl-danger', kind: 'label', label: 'Destructive' },
  {
    id: 'reset-layout',
    label: 'Reset workspace',
    glyph: '✕',
    tone: 'danger',
  },
];

const PREFERENCES_MENU_ITEMS: readonly MenuItem[] = [
  { id: 'lbl-display', kind: 'label', label: 'Display' },
  { id: 'word-wrap', kind: 'checkbox', label: 'Word wrap', checked: true },
  { id: 'line-numbers', kind: 'checkbox', label: 'Line numbers', checked: true },
  { id: 'minimap', kind: 'checkbox', label: 'Minimap', checked: false },
  { id: 'sep-sort', kind: 'separator' },
  { id: 'lbl-sort', kind: 'label', label: 'Sort order' },
  { id: 'sort-name', kind: 'radio', groupKey: 'sort', label: 'Name', checked: true },
  { id: 'sort-updated', kind: 'radio', groupKey: 'sort', label: 'Last updated', checked: false },
  { id: 'sort-status', kind: 'radio', groupKey: 'sort', label: 'Status', checked: false },
];

const COMPACT_CONTEXT_ITEMS: readonly MenuItem[] = [
  { id: 'copy', label: 'Copy path', shortcutKeys: ['Ctrl', 'C'] },
  { id: 'rename', label: 'Rename', shortcutKeys: ['F2'] },
  { id: 'pin', label: 'Pin item', disabled: true },
  { id: 'sep-ctx', kind: 'separator' },
  { id: 'remove', label: 'Remove', tone: 'danger', shortcutKeys: ['Del'] },
];

export const MENU_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'menu',
  title: 'Menu',
  category: 'layers-and-collections',
  summary: 'Present a group of actions with labels, optional shortcuts, and unavailable states.',
  parts: [
    'root',
    'groupLabel',
    'separator',
    'item',
    'checkboxItem',
    'radioItem',
    'indicator',
    'glyph',
    'label',
    'shortcut',
  ],
  scenes: [
    {
      id: 'menu-command-actions',
      title: 'Command actions',
      description:
        'Grouped actions with keyboard shortcuts, an unavailable disabled row, and a destructive command.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderMenu(ctx, {
          id: 'sink-menu-commands',
          ariaLabel: 'Command actions',
          items: COMMAND_MENU_ITEMS,
        }),
    },
    {
      id: 'menu-view-preferences',
      title: 'View preferences',
      description: 'Checkable display toggles paired with mutually exclusive radio sort options.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderMenu(ctx, {
          id: 'sink-menu-preferences',
          ariaLabel: 'View preferences',
          items: PREFERENCES_MENU_ITEMS,
        }),
    },
    {
      id: 'menu-compact-context',
      title: 'Compact context menu',
      description: 'Tight row height and insets for dense contextual actions.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderMenu(ctx, {
          id: 'sink-menu-compact',
          ariaLabel: 'Context actions',
          density: 'compact',
          items: COMPACT_CONTEXT_ITEMS,
        }),
    },
  ],
};
