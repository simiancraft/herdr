/**
 * Kitchen-sink catalogue scenes for `toolbar`, showing mixed toggles, actions,
 * unavailable items (both skipped and focusable-when-disabled), pending slots,
 * horizontal and vertical orientations, and strip-level hover isolation.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderToolbar } from './toolbar.ts';

export const TOOLBAR_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'toolbar',
  title: 'Toolbar',
  category: 'basics',
  summary:
    'Grouped action and toggle strip with role="toolbar", roving horizontal or vertical arrow navigation, 1 px group rules, and child-only hover styling.',
  parts: ['root', 'group', 'separator', 'item', 'icon', 'label', 'spinner'],
  scenes: [
    {
      id: 'toolbar-mixed-groups',
      title: 'Mixed Toggles, Actions, and Unavailable Items',
      description:
        'Three groups separated by 1 px rules combining toggle controls (cyan edge when active), action buttons, a pending action, and disabled items.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderToolbar(ctx, {
          id: 'sink-toolbar-mixed',
          ariaLabel: 'Workspace controls',
          defaultPressedIds: ['grid', 'snap'],
          groups: [
            {
              id: 'view',
              label: 'View toggles',
              items: [
                {
                  id: 'grid',
                  kind: 'toggle',
                  iconText: '⊞',
                  ariaLabel: 'Toggle grid overlay',
                  tooltip: 'Grid overlay',
                },
                {
                  id: 'snap',
                  kind: 'toggle',
                  iconText: '⌖',
                  ariaLabel: 'Toggle snap alignment',
                  tooltip: 'Snap alignment',
                },
                {
                  id: 'guides',
                  kind: 'toggle',
                  iconText: '┆',
                  ariaLabel: 'Toggle layout guides',
                  tooltip: 'Layout guides',
                },
              ],
            },
            {
              id: 'actions',
              label: 'Document actions',
              items: [
                {
                  id: 'run',
                  kind: 'action',
                  iconText: '▶',
                  label: 'Run',
                  tooltip: 'Run active task',
                },
                {
                  id: 'sync',
                  kind: 'action',
                  iconText: '↻',
                  label: 'Sync',
                  pending: true,
                  tooltip: 'Syncing state',
                },
              ],
            },
            {
              id: 'unavailable',
              label: 'Unavailable actions',
              items: [
                {
                  id: 'publish',
                  kind: 'action',
                  iconText: '↑',
                  ariaLabel: 'Publish changes (unavailable)',
                  tooltip: 'Requires clean working tree',
                  disabled: true,
                  focusableWhenDisabled: true,
                },
                {
                  id: 'archive',
                  kind: 'action',
                  iconText: '✕',
                  ariaLabel: 'Archive item (disabled)',
                  disabled: true,
                },
              ],
            },
          ],
        }),
    },
    {
      id: 'toolbar-compact-and-focus',
      title: 'Compact Density, Keyboard Focus, and Vertical Orientation',
      description:
        'Compact icon strip with a focused target beside a vertical grouped toolbar using ArrowUp and ArrowDown navigation.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-toolbar-orientations')
          .gap(tokens.space.s16)
          .items_start()
          .flex_wrap()
          .children([
            v_flex()
              .gap(tokens.space.s8)
              .children([
                renderToolbar(ctx, {
                  id: 'sink-toolbar-compact',
                  ariaLabel: 'Compact icon actions',
                  density: 'compact',
                  defaultPressedIds: ['filter'],
                  groups: [
                    {
                      id: 'filter-group',
                      items: [
                        {
                          id: 'filter',
                          kind: 'toggle',
                          iconText: '▽',
                          ariaLabel: 'Filter items',
                          focused: true,
                        },
                        {
                          id: 'sort',
                          kind: 'action',
                          iconText: '⇅',
                          ariaLabel: 'Sort items',
                        },
                      ],
                    },
                    {
                      id: 'extra-group',
                      items: [
                        {
                          id: 'refresh',
                          kind: 'action',
                          iconText: '↻',
                          ariaLabel: 'Refresh list',
                        },
                      ],
                    },
                  ],
                }),
              ]),
            renderToolbar(ctx, {
              id: 'sink-toolbar-vertical',
              ariaLabel: 'Vertical tool strip',
              orientation: 'vertical',
              defaultPressedIds: ['select'],
              groups: [
                {
                  id: 'tools',
                  items: [
                    {
                      id: 'select',
                      kind: 'toggle',
                      iconText: '↖',
                      ariaLabel: 'Select tool',
                    },
                    {
                      id: 'pan',
                      kind: 'toggle',
                      iconText: '✥',
                      ariaLabel: 'Pan tool',
                    },
                  ],
                },
                {
                  id: 'zoom',
                  items: [
                    {
                      id: 'zoom-in',
                      kind: 'action',
                      iconText: '+',
                      ariaLabel: 'Zoom in',
                    },
                    {
                      id: 'zoom-out',
                      kind: 'action',
                      iconText: '-',
                      ariaLabel: 'Zoom out',
                    },
                  ],
                },
              ],
            }),
          ]);
      },
    },
  ],
};
