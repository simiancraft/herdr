/**
 * Kitchen-sink catalogue scenes for `menubar`, covering a persistent
 * application menubar with an open `View` menu showing grouped actions,
 * checkboxes, and shortcuts; a closed menubar with a disabled `Deploy` heading
 * demonstrating horizontal roving and `ArrowRight` open-menu switching; and a
 * compact density panel menubar.
 */

import type { NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type MenubarHeading, renderMenubar } from './menubar.ts';

const APPLICATION_HEADINGS: readonly MenubarHeading[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      { id: 'lbl-session', kind: 'label', label: 'Session' },
      { id: 'new-pane', label: 'New pane', shortcutKeys: ['Ctrl', 'N'] },
      { id: 'open-layout', label: 'Open layout', shortcutKeys: ['Ctrl', 'O'] },
      { id: 'save-layout', label: 'Save layout', shortcutKeys: ['Ctrl', 'S'] },
      { id: 'sep-ws', kind: 'separator' },
      { id: 'close-workspace', label: 'Close workspace', tone: 'danger' },
    ],
  },
  {
    id: 'view',
    label: 'View',
    items: [
      { id: 'lbl-layout', kind: 'label', label: 'Layout' },
      { id: 'zoom-in', label: 'Zoom in', shortcutKeys: ['Ctrl', '+'] },
      { id: 'zoom-out', label: 'Zoom out', shortcutKeys: ['Ctrl', '-'] },
      { id: 'reset-zoom', label: 'Reset zoom', shortcutKeys: ['Ctrl', '0'] },
      { id: 'sep-view', kind: 'separator' },
      { id: 'lbl-panels', kind: 'label', label: 'Panels' },
      {
        id: 'show-sidebar',
        kind: 'checkbox',
        label: 'Sidebar',
        checked: true,
        shortcutKeys: ['Ctrl', 'B'],
      },
      {
        id: 'show-status',
        kind: 'checkbox',
        label: 'Status strip',
        checked: true,
      },
      {
        id: 'show-grid',
        kind: 'checkbox',
        label: 'Grid overlay',
        checked: false,
        shortcutKeys: ['Shift', 'G'],
      },
    ],
  },
  {
    id: 'telemetry',
    label: 'Telemetry',
    items: [
      { id: 'lbl-stream', kind: 'label', label: 'Stream' },
      { id: 'capture-trace', label: 'Capture trace', shortcutKeys: ['F9'] },
      { id: 'clear-buffer', label: 'Clear buffer', shortcutKeys: ['Ctrl', 'L'] },
      { id: 'export-csv', label: 'Export CSV', disabled: true },
    ],
  },
  {
    id: 'help',
    label: 'Help',
    items: [
      { id: 'shortcuts', label: 'Keyboard shortcuts', shortcutKeys: ['?'] },
      { id: 'diagnostics', label: 'Run diagnostics' },
      { id: 'sep-help', kind: 'separator' },
      { id: 'about', label: 'About console' },
    ],
  },
];

const DISABLED_HEADING_BAR: readonly MenubarHeading[] = [
  {
    id: 'session',
    label: 'Session',
    items: [
      { id: 'connect', label: 'Connect target', shortcutKeys: ['Ctrl', 'K'] },
      { id: 'disconnect', label: 'Disconnect' },
    ],
  },
  {
    id: 'deploy',
    label: 'Deploy',
    disabled: true,
    tooltip: 'Unavailable until verification passes',
    items: [{ id: 'release', label: 'Publish build' }],
  },
  {
    id: 'inspect',
    label: 'Inspect',
    items: [
      { id: 'inspector-tree', label: 'Component tree', shortcutKeys: ['Ctrl', 'I'] },
      { id: 'inspector-logs', label: 'Event log' },
    ],
  },
  {
    id: 'window',
    label: 'Window',
    items: [
      { id: 'split-right', label: 'Split right', shortcutKeys: ['Ctrl', '\\'] },
      { id: 'focus-next', label: 'Focus next pane' },
    ],
  },
];

const COMPACT_PANEL_HEADINGS: readonly MenubarHeading[] = [
  {
    id: 'file',
    label: 'File',
    items: [
      { id: 'reload', label: 'Reload', shortcutKeys: ['Ctrl', 'R'] },
      { id: 'duplicate', label: 'Duplicate' },
    ],
  },
  {
    id: 'filter',
    label: 'Filter',
    items: [
      { id: 'errors-only', kind: 'checkbox', label: 'Errors only', checked: false },
      { id: 'warnings', kind: 'checkbox', label: 'Include warnings', checked: true },
    ],
  },
  {
    id: 'export',
    label: 'Export',
    items: [
      { id: 'copy-json', label: 'Copy JSON', shortcutKeys: ['Ctrl', 'C'] },
      { id: 'save-log', label: 'Save log' },
    ],
  },
];

export const MENUBAR_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'menubar',
  title: 'Menubar',
  category: 'layers-and-collections',
  summary: 'Move among persistent menu headings and open their action lists.',
  parts: ['root', 'itemWrapper', 'trigger', 'triggerLabel', 'indicator', 'popupSurface'],
  scenes: [
    {
      id: 'menubar-application',
      title: 'Application menubar',
      description:
        'Persistent Workspace, View, Telemetry, and Help headings with View open showing grouped actions, checkboxes, and shortcuts.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderMenubar(ctx, {
          id: 'sink-menubar-app',
          ariaLabel: 'Application menu',
          defaultOpenMenuId: 'view',
          headings: APPLICATION_HEADINGS,
        }),
    },
    {
      id: 'menubar-disabled-heading',
      title: 'Closed with disabled heading',
      description:
        'Closed menubar with a disabled Deploy heading demonstrating horizontal roving and ArrowRight open-menu switching.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderMenubar(ctx, {
          id: 'sink-menubar-disabled',
          ariaLabel: 'Release controls',
          headings: DISABLED_HEADING_BAR,
        }),
    },
    {
      id: 'menubar-compact-panel',
      title: 'Compact panel menubar',
      description: 'Compact density heading strip for dense inspector and utility panels.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderMenubar(ctx, {
          id: 'sink-menubar-compact',
          ariaLabel: 'Panel menu',
          density: 'compact',
          headings: COMPACT_PANEL_HEADINGS,
        }),
    },
  ],
};
