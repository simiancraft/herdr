/**
 * Kitchen-sink catalogue scenes for `virtual-list`, demonstrating a 10,000-row
 * telemetry log with bounded windowing, variable-height single-line and
 * two-line event rows, and an empty state.
 */

import type { NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../adapter/render-part.ts';
import type { KitTone } from '../../skins/contract.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderVirtualList, type VirtualListItem } from './virtual-list.ts';

const TELEMETRY_COUNT = 10_000;
const SINGLE_LINE_ROW_H = 36;
const TWO_LINE_ROW_H = 56;

const TELEMETRY_PROFILES: ReadonlyArray<{
  readonly glyph: string;
  readonly tone: KitTone;
  readonly label: string;
}> = [
  { glyph: '●', tone: 'info', label: 'Packet frame synced' },
  { glyph: '◆', tone: 'success', label: 'Heartbeat acknowledged' },
  { glyph: '▲', tone: 'warning', label: 'Buffer watermark crossed' },
  { glyph: '■', tone: 'neutral', label: 'Checkpoint archived' },
  { glyph: '!', tone: 'danger', label: 'CRC retry dispatched' },
];

let cachedTelemetryItems: readonly VirtualListItem[] | null = null;

export const VIRTUAL_LIST_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'virtual-list',
  title: 'Virtual List',
  category: 'layers-and-collections',
  summary: 'Browse thousands of fixed or variable rows inside a bounded viewport.',
  parts: ['root', 'header', 'viewport', 'row', 'glyph', 'title', 'subtitle', 'meta', 'empty'],
  scenes: [
    {
      id: 'virtual-list-telemetry-log',
      title: 'Telemetry log (10,000 rows)',
      description:
        'Bounded virtual window over 10,000 rows with a committed cyan selection, a distinct active keyboard highlight, and a live position readout.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderVirtualList(ctx, {
          id: 'sink-virtual-list-telemetry',
          ariaLabel: 'Telemetry log',
          headerLabel: 'Telemetry log',
          showHeader: true,
          items: getTelemetryLogItems(),
          itemExtent: SINGLE_LINE_ROW_H,
          viewportHeight: 240,
          defaultSelectedKeys: ['log-00002'],
          defaultHighlightedKey: 'log-00004',
          focused: true,
        }),
    },
    {
      id: 'virtual-list-variable-heights',
      title: 'Variable-height event rows',
      description:
        'Mixes 36px single-line rows and 56px two-line rows with multiple selection enabled.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { items, sizes } = buildVariableEventRows();
        return renderVirtualList(ctx, {
          id: 'sink-virtual-list-variable',
          ariaLabel: 'Variable height events',
          headerLabel: 'Event stream',
          showHeader: true,
          selectionMode: 'multiple',
          items,
          itemSizes: sizes,
          viewportHeight: 224,
          defaultSelectedKeys: ['evt-001', 'evt-004'],
          defaultHighlightedKey: 'evt-002',
        });
      },
    },
    {
      id: 'virtual-list-empty',
      title: 'Empty state',
      description: 'Displays a status readout when no items match the current dataset.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderVirtualList(ctx, {
          id: 'sink-virtual-list-empty',
          ariaLabel: 'Empty telemetry log',
          headerLabel: 'Filtered log',
          showHeader: true,
          items: [],
          itemExtent: SINGLE_LINE_ROW_H,
          viewportHeight: 160,
          emptyMessage: 'No telemetry records available.',
        }),
    },
  ],
};

function getTelemetryLogItems(): readonly VirtualListItem[] {
  if (cachedTelemetryItems !== null) return cachedTelemetryItems;
  const rows: VirtualListItem[] = [];
  for (let i = 0; i < TELEMETRY_COUNT; i += 1) {
    const profile = TELEMETRY_PROFILES[i % TELEMETRY_PROFILES.length];
    const seq = String(i + 1).padStart(5, '0');
    const sec = i % 60;
    const min = Math.floor(i / 60) % 60;
    const hr = Math.floor(i / 3600) % 24;
    const stamp = `${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    rows.push({
      key: `log-${seq}`,
      title: `SEQ-${seq} ${profile?.label ?? 'Telemetry entry'}`,
      glyph: profile?.glyph ?? '●',
      tone: profile?.tone ?? 'neutral',
      meta: stamp,
    });
  }
  cachedTelemetryItems = rows;
  return rows;
}

function buildVariableEventRows(): {
  readonly items: readonly VirtualListItem[];
  readonly sizes: readonly number[];
} {
  const items: VirtualListItem[] = [];
  const sizes: number[] = [];
  for (let i = 0; i < 40; i += 1) {
    const isTwoLine = i % 2 === 1;
    const profile = TELEMETRY_PROFILES[i % TELEMETRY_PROFILES.length];
    const seq = String(i + 1).padStart(3, '0');
    items.push({
      key: `evt-${seq}`,
      title: `Event ${seq}: ${profile?.label ?? 'Status update'}`,
      subtitle: isTwoLine
        ? `Channel ${(i % 4) + 1} completed diagnostic pass with 0 dropped frames`
        : undefined,
      glyph: profile?.glyph ?? '●',
      tone: profile?.tone ?? 'neutral',
      meta: isTwoLine ? '56px' : '36px',
    });
    sizes.push(isTwoLine ? TWO_LINE_ROW_H : SINGLE_LINE_ROW_H);
  }
  return { items, sizes };
}
