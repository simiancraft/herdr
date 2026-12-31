/**
 * Kitchen-sink catalogue scenes for `tree`, covering a deep four-level sector
 * discovery hierarchy with persistent ancestry inspection, a multi-select
 * telemetry subsystem tree with a disabled offline branch, and a compact
 * file/module hierarchy paired with an empty tree state.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTree, type TreeNode } from './tree.ts';

const SECTOR_HIERARCHY: readonly TreeNode[] = [
  {
    id: 'orion-arm',
    label: 'Orion Arm',
    detail: '2 reaches',
    glyphText: '◎',
    children: [
      {
        id: 'carina-reach',
        label: 'Carina Reach',
        detail: '2 relays',
        glyphText: '◈',
        children: [
          {
            id: 'relay-borealis',
            label: 'Relay Borealis',
            detail: 'Nominal',
            glyphText: '◇',
            children: [
              {
                id: 'beacon-core',
                label: 'Beacon Core',
                detail: '14 ms · 99.8%',
                glyphText: '●',
              },
              {
                id: 'sensor-array',
                label: 'Sensor Array',
                detail: '18 ms · 98.4%',
                glyphText: '●',
              },
            ],
          },
          {
            id: 'relay-cygnus',
            label: 'Relay Cygnus',
            detail: 'Standby',
            glyphText: '◇',
            children: [
              {
                id: 'backup-transponder',
                label: 'Backup Transponder',
                detail: 'Idle',
                glyphText: '○',
              },
            ],
          },
        ],
      },
      {
        id: 'vela-reach',
        label: 'Vela Reach',
        detail: 'Collapsed',
        glyphText: '◈',
        children: [
          {
            id: 'vela-outpost',
            label: 'Vela Outpost',
            detail: '42 ms',
            glyphText: '◇',
          },
        ],
      },
    ],
  },
  {
    id: 'perseus-rim',
    label: 'Perseus Rim',
    detail: '1 buoy',
    glyphText: '◎',
    children: [
      {
        id: 'rim-buoy-01',
        label: 'Rim Buoy 01',
        detail: '67 ms',
        glyphText: '●',
      },
    ],
  },
];

const TELEMETRY_TREE: readonly TreeNode[] = [
  {
    id: 'sys-propulsion',
    label: 'Propulsion',
    detail: 'Online',
    glyphText: '▲',
    children: [
      { id: 'prop-thrusters', label: 'Vector Thrusters', detail: 'Active', glyphText: '●' },
      { id: 'prop-manifold', label: 'Fuel Manifold', detail: 'Balanced', glyphText: '●' },
    ],
  },
  {
    id: 'sys-comms',
    label: 'Communications',
    detail: 'Offline',
    glyphText: '✕',
    disabled: true,
    children: [
      { id: 'comms-uplink', label: 'High-Gain Uplink', detail: 'Unreachable' },
      { id: 'comms-mesh', label: 'Local Mesh', detail: 'Unreachable' },
    ],
  },
  {
    id: 'sys-diagnostics',
    label: 'Diagnostics',
    detail: 'Online',
    glyphText: '◆',
    children: [
      { id: 'diag-thermal', label: 'Thermal Sensors', detail: '34 C', glyphText: '●' },
      { id: 'diag-bus', label: 'Power Bus', detail: '28.4 V', glyphText: '●' },
    ],
  },
];

const MODULE_TREE: readonly TreeNode[] = [
  {
    id: 'dir-src',
    label: 'src',
    detail: '2 folders',
    children: [
      {
        id: 'dir-behaviors',
        label: 'behaviors',
        detail: '3 files',
        children: [
          { id: 'file-tree', label: 'tree.ts', detail: '179 ln' },
          { id: 'file-selection', label: 'selection.ts', detail: '210 ln' },
          { id: 'file-typeahead', label: 'typeahead.ts', detail: '119 ln' },
        ],
      },
      {
        id: 'dir-skins',
        label: 'skins',
        detail: '2 files',
        children: [
          { id: 'file-tokens', label: 'tokens.ts', detail: '486 ln' },
          { id: 'file-neutral-tree', label: 'neutral-tree.ts', detail: '260 ln' },
        ],
      },
    ],
  },
  { id: 'file-readme', label: 'README.md', detail: '4.1 KB' },
];

export const TREE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'tree',
  title: 'Tree',
  category: 'layers-and-collections',
  summary:
    'Expand nested branches in place and inspect a selected node without losing its ancestry.',
  parts: [
    'root',
    'ancestryBar',
    'ancestryTrail',
    'ancestryDetail',
    'tree',
    'item',
    'chevron',
    'glyph',
    'label',
    'detail',
    'empty',
  ],
  scenes: [
    {
      id: 'tree-sector-discovery',
      title: 'Deep Sector Discovery Hierarchy',
      description:
        'Four-level hierarchy with expanded and collapsed branches plus a persistent ancestry inspection bar preserving the selected node trail.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderTree(ctx, {
          id: 'sink-tree-sectors',
          ariaLabel: 'Sector discovery hierarchy',
          defaultExpandedKeys: ['orion-arm', 'carina-reach', 'relay-borealis'],
          defaultSelectedKeys: ['beacon-core'],
          nodes: SECTOR_HIERARCHY,
        }),
    },
    {
      id: 'tree-multi-telemetry',
      title: 'Multi-Select Telemetry Subsystems',
      description:
        'Multi-select subsystem hierarchy with an offline disabled branch skipped by roving focus and selection.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderTree(ctx, {
          id: 'sink-tree-telemetry',
          ariaLabel: 'Telemetry subsystems',
          selectionMode: 'multiple',
          defaultExpandedKeys: ['sys-propulsion', 'sys-comms', 'sys-diagnostics'],
          defaultSelectedKeys: ['prop-thrusters', 'diag-thermal'],
          nodes: TELEMETRY_TREE,
        }),
    },
    {
      id: 'tree-compact-and-empty',
      title: 'Compact Module Tree & Empty State',
      description:
        'Compact density source module hierarchy paired with an empty tree status state.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-tree-compact-empty')
          .gap(tokens.space.s12)
          .w_full()
          .children([
            renderTree(ctx, {
              id: 'sink-tree-modules',
              ariaLabel: 'Module hierarchy',
              density: 'compact',
              variant: 'surface',
              defaultExpandedKeys: ['dir-src', 'dir-behaviors'],
              defaultSelectedKeys: ['file-tree'],
              nodes: MODULE_TREE,
            }),
            renderTree(ctx, {
              id: 'sink-tree-empty',
              ariaLabel: 'Empty hierarchy',
              density: 'compact',
              nodes: [],
              emptyLabel: 'No nodes match the current workspace filter.',
            }),
          ]);
      },
    },
  ],
};
