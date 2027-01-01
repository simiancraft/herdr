/**
 * Kitchen-sink catalogue scenes for `table`, demonstrating a rich agents
 * telemetry data grid with planet thumbnails, glyphs, monospace right-aligned
 * metrics with reserved unit slots, missing vs zero readings, inline actions,
 * narrow horizontal and vertical overflow scrolling, and an empty filtered state.
 */

import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTable } from './table.ts';
import type { TableColumn, TableRowData } from './table-cells.ts';

const AGENT_COLUMNS: readonly TableColumn[] = [
  { key: 'name', label: 'Agent', minWidth: 220, sortable: true },
  { key: 'state', label: 'State', minWidth: 112, sortable: true },
  {
    key: 'context',
    label: 'Context used',
    minWidth: 132,
    numeric: true,
    unit: 'k tok',
    sortable: true,
  },
  {
    key: 'throughput',
    label: 'Throughput',
    minWidth: 132,
    numeric: true,
    unit: 'tokens/min',
    sortable: true,
  },
  { key: 'helpers', label: 'Helpers', minWidth: 100, numeric: true, sortable: true },
  { key: 'action', label: 'Action', width: 96, align: 'right' },
];

const AGENT_ROWS: readonly TableRowData[] = [
  {
    id: 'agent-orion',
    cells: {
      name: {
        text: 'Orion Synthesizer',
        secondaryText: 'Anthropic',
        imageSrc: 'mods/simian-space/planet-0.webp',
        imageAlt: 'Orion planet thumbnail',
      },
      state: { text: 'Running', glyph: '●', tone: 'success' },
      context: 64.2,
      throughput: 142,
      helpers: 6,
      action: { action: { id: 'sink-table-inspect-orion', label: 'Inspect', variant: 'ghost' } },
    },
  },
  {
    id: 'agent-lyra',
    cells: {
      name: {
        text: 'Lyra Long-Horizon Telemetry Coordinator and Verification Runner',
        secondaryText: 'Google DeepMind',
        imageSrc: 'mods/simian-space/planet-1.webp',
        imageAlt: 'Lyra planet thumbnail',
        tooltip:
          'Lyra Long-Horizon Telemetry Coordinator and Verification Runner (Google DeepMind)',
      },
      state: { text: 'Waiting', glyph: '◐', tone: 'warning' },
      context: 184.5,
      throughput: 88,
      helpers: 128,
      action: { action: { id: 'sink-table-inspect-lyra', label: 'Inspect', variant: 'ghost' } },
    },
  },
  {
    id: 'agent-cygnus',
    cells: {
      name: {
        text: 'Cygnus Indexer',
        secondaryText: 'OpenAI',
        imageSrc: 'mods/simian-space/thumb-0.png',
        imageAlt: 'Cygnus planet thumbnail',
      },
      state: { text: 'Idle', glyph: '○', tone: 'neutral' },
      context: 0,
      throughput: 0,
      helpers: 0,
      action: { action: { id: 'sink-table-inspect-cygnus', label: 'Inspect', variant: 'ghost' } },
    },
  },
  {
    id: 'agent-vega',
    cells: {
      name: {
        text: 'Vega Archivist',
        secondaryText: 'Local Runtime',
        imageSrc: 'mods/simian-space/planet-0.webp',
        imageAlt: 'Vega planet thumbnail',
      },
      state: { text: 'Blocked', glyph: '!', tone: 'danger' },
      context: null,
      throughput: null,
      helpers: null,
      action: { action: { id: 'sink-table-inspect-vega', label: 'Inspect', variant: 'ghost' } },
    },
  },
];

const OVERFLOW_COLUMNS: readonly TableColumn[] = [
  { key: 'name', label: 'Agent', width: 176, sortable: true },
  { key: 'state', label: 'State', width: 108, sortable: true },
  { key: 'context', label: 'Context', width: 124, numeric: true, unit: 'k tok', sortable: true },
  {
    key: 'throughput',
    label: 'Throughput',
    width: 124,
    numeric: true,
    unit: 'tokens/min',
    sortable: true,
  },
  { key: 'helpers', label: 'Helpers', width: 96, numeric: true, sortable: true },
  { key: 'latency', label: 'Latency', width: 112, numeric: true, unit: 'ms', sortable: true },
];

const OVERFLOW_ROWS: readonly TableRowData[] = [
  {
    id: 'ov-1',
    cells: {
      name: { text: 'Altair Relay', secondaryText: 'Anthropic' },
      state: { text: 'Running', glyph: '●', tone: 'success' },
      context: 42.1,
      throughput: 126,
      helpers: 6,
      latency: 18,
    },
  },
  {
    id: 'ov-2',
    cells: {
      name: { text: 'Deneb Planner', secondaryText: 'OpenAI' },
      state: { text: 'Waiting', glyph: '◐', tone: 'warning' },
      context: 118.4,
      throughput: 64,
      helpers: 128,
      latency: 44,
    },
  },
  {
    id: 'ov-3',
    cells: {
      name: { text: 'Rigel Scout', secondaryText: 'Google DeepMind' },
      state: { text: 'Idle', glyph: '○', tone: 'neutral' },
      context: 0,
      throughput: 0,
      helpers: 0,
      latency: 9,
    },
  },
  {
    id: 'ov-4',
    cells: {
      name: { text: 'Polaris Probe', secondaryText: 'Local Runtime' },
      state: { text: 'Blocked', glyph: '!', tone: 'danger' },
      context: null,
      throughput: null,
      helpers: null,
      latency: null,
    },
  },
  {
    id: 'ov-5',
    cells: {
      name: { text: 'Spica Monitor', secondaryText: 'Anthropic' },
      state: { text: 'Running', glyph: '●', tone: 'success' },
      context: 79.0,
      throughput: 109,
      helpers: 12,
      latency: 23,
    },
  },
  {
    id: 'ov-6',
    cells: {
      name: { text: 'Capella Cache', secondaryText: 'OpenAI' },
      state: { text: 'Running', glyph: '●', tone: 'success' },
      context: 31.6,
      throughput: 154,
      helpers: 4,
      latency: 14,
    },
  },
];

export const TABLE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'table',
  title: 'Table',
  category: 'layers-and-collections',
  summary: 'Compare dense telemetry records with sorting, row selection, and inline actions.',
  parts: [
    'root',
    'viewport',
    'table',
    'header',
    'headerRow',
    'columnHeader',
    'sortTrigger',
    'sortIndicator',
    'body',
    'row',
    'selectCheckbox',
    'cell',
    'thumbnail',
    'glyph',
    'cellText',
    'secondaryText',
    'unit',
    'empty',
  ],
  scenes: [
    {
      id: 'table-agents-telemetry',
      title: 'Agents telemetry',
      description:
        'Sortable metrics with planet thumbnails, glyphs, reserved unit slots, missing vs zero values, and inline actions.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderTable(ctx, {
          id: 'sink-table-agents',
          ariaLabel: 'Active agents telemetry',
          columns: AGENT_COLUMNS,
          rows: AGENT_ROWS,
          selectionMode: 'single',
          defaultSelectedKeys: ['agent-orion'],
          defaultSortKey: 'helpers',
          defaultSortDirection: 'desc',
        }),
    },
    {
      id: 'table-narrow-overflow',
      title: 'Horizontal and vertical overflow',
      description:
        'Keeps agent name and state visible first while fixed-width metric columns scroll in lockstep with aligned headers.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return renderTable(ctx, {
          id: 'sink-table-overflow',
          ariaLabel: 'Narrow scrollable agents telemetry',
          columns: OVERFLOW_COLUMNS,
          rows: OVERFLOW_ROWS,
          selectionMode: 'multiple',
          defaultSelectedKeys: ['ov-1'],
          maxWidth: tokens.space.s32 * 12,
          maxHeight: tokens.space.s32 * 6,
        });
      },
    },
    {
      id: 'table-empty-filtered',
      title: 'Empty and filtered results',
      description: 'Displays a quiet status row inside the ruled frame when no rows match.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderTable(ctx, {
          id: 'sink-table-empty',
          ariaLabel: 'Filtered agents telemetry',
          columns: AGENT_COLUMNS,
          rows: [],
          emptyMessage: 'No agents match the active filter.',
          emptyDescription: 'Clear or adjust the current filter to restore telemetry rows.',
        }),
    },
  ],
};
