/**
 * Kitchen-sink catalogue scenes for `timeline`, demonstrating an interactive
 * inspectable event stream with two same-time events, an unreported timestamp
 * at the final entry without a trailing spine, status tones on nodes, a
 * disabled entry, passive read-only entries, and compact versus regular
 * density.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderTimeline, type TimelineItemInput } from './timeline.ts';

const INSPECTABLE_EVENTS: readonly TimelineItemInput[] = [
  {
    value: 'boot',
    timestamp: '14:00',
    title: 'Telemetry link established',
    detail: 'Primary relay synchronized across four active nodes.',
    tone: 'success',
  },
  {
    value: 'sync-a',
    timestamp: '14:02',
    title: 'Sector checksum verified',
    detail: 'First of two same-time events recorded without an invented interval.',
    tone: 'info',
  },
  {
    value: 'sync-b',
    timestamp: '14:02',
    title: 'Thermal threshold advisory',
    detail: 'Second event sharing timestamp 14:02 while preserving source order.',
    tone: 'warning',
    focused: true,
  },
  {
    value: 'archived',
    timestamp: '14:05',
    title: 'Manual override locked',
    detail: 'Disabled entry skipped by vertical ArrowUp, ArrowDown, Home, and End navigation.',
    tone: 'danger',
    disabled: true,
  },
  {
    value: 'unreported',
    timestamp: null,
    title: 'Unattributed signal packet',
    detail: 'Final entry renders Not reported in unknown ink with zero spine extending below it.',
    tone: 'neutral',
  },
];

const DENSITY_EVENTS: readonly TimelineItemInput[] = [
  {
    value: 'd1',
    timestamp: '09:15',
    title: 'Snapshot queued',
    detail: 'Awaiting worker confirmation.',
    tone: 'accent',
    pending: true,
  },
  {
    value: 'd2',
    timestamp: '09:15',
    title: 'Manifest sealed',
    detail: 'Same-time follow-up entry.',
    tone: 'success',
  },
  {
    value: 'd3',
    timestamp: null,
    title: 'Pending archive audit',
    tone: 'warning',
  },
];

export const TIMELINE_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'timeline',
  title: 'Timeline',
  category: 'basics',
  summary:
    'Ordered event reader with an aligned timestamp column, single hairline spine terminating at the final entry, tone-coded symbol nodes, and selectable or passive entry plates.',
  parts: ['root', 'row', 'timestamp', 'rail', 'node', 'spine', 'entry', 'title', 'detail'],
  scenes: [
    {
      id: 'timeline-inspectable',
      title: 'Inspectable Events, Same-Time Entries & Unreported Time',
      description:
        'Selectable timeline with tone nodes, two 14:02 same-time events, a disabled entry, cyan selected left edge rule, and a final Not reported entry with no trailing spine.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderTimeline(ctx, {
          id: 'sink-timeline-inspectable',
          label: 'Inspectable mission events',
          selectable: true,
          defaultValue: 'sync-b',
          items: INSPECTABLE_EVENTS,
        }),
    },
    {
      id: 'timeline-passive',
      title: 'Passive Read-Only Stream',
      description:
        'Non-selectable timeline rendering quiet plates without pointer affordances or tab stops, omitting empty detail slots cleanly.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderTimeline(ctx, {
          id: 'sink-timeline-passive',
          label: 'Read-only audit stream',
          selectable: false,
          items: [
            {
              value: 'p1',
              timestamp: '11:30',
              title: 'Configuration snapshot loaded',
              tone: 'info',
            },
            {
              value: 'p2',
              timestamp: null,
              title: 'Legacy migration marker',
              detail: 'Timestamp omitted by upstream source.',
              tone: 'neutral',
            },
          ],
        }),
    },
    {
      id: 'timeline-density',
      title: 'Compact vs Regular Density',
      description:
        'Compares 8px compact and 10px regular nodes, aligned timestamp widths, and compact versus regular plate padding.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-timeline-density')
          .gap(tokens.space.s16)
          .w_full()
          .children([
            renderTimeline(ctx, {
              id: 'sink-timeline-compact',
              label: 'Compact timeline',
              density: 'compact',
              selectable: true,
              defaultValue: 'd1',
              items: DENSITY_EVENTS,
            }),
            renderTimeline(ctx, {
              id: 'sink-timeline-regular',
              label: 'Regular timeline',
              density: 'regular',
              selectable: true,
              defaultValue: 'd2',
              items: DENSITY_EVENTS,
            }),
          ]);
      },
    },
  ],
};
