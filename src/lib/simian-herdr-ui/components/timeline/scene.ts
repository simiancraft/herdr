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
    detail: 'Four nodes connected.',
    tone: 'success',
  },
  {
    value: 'sync-a',
    timestamp: '14:02',
    title: 'Sector checksum verified',
    detail: 'All sectors passed.',
    tone: 'info',
  },
  {
    value: 'sync-b',
    timestamp: '14:02',
    title: 'Temperature above limit',
    detail: 'Cooling fan started.',
    tone: 'warning',
    focused: true,
  },
  {
    value: 'archived',
    timestamp: '14:05',
    title: 'Manual override locked',
    detail: 'Only operators can unlock this control.',
    tone: 'danger',
    disabled: true,
  },
  {
    value: 'unreported',
    timestamp: null,
    title: 'Signal received',
    detail: 'The relay sent no timestamp.',
    tone: 'neutral',
  },
];

const DENSITY_EVENTS: readonly TimelineItemInput[] = [
  {
    value: 'd1',
    timestamp: '09:15',
    title: 'Snapshot queued',
    detail: 'Waiting for a worker.',
    tone: 'accent',
    pending: true,
  },
  {
    value: 'd2',
    timestamp: '09:15',
    title: 'Manifest sealed',
    detail: 'All files accounted for.',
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
  summary: 'Follow events in the order they arrived.',
  parts: ['root', 'row', 'timestamp', 'rail', 'node', 'spine', 'entry', 'title', 'detail'],
  scenes: [
    {
      id: 'timeline-inspectable',
      title: 'Event history',
      description: 'Select an event. Two share a time, and the last has no timestamp.',
      render: (ctx: KitRenderContext): NativeElement =>
        renderTimeline(ctx, {
          id: 'sink-timeline-inspectable',
          label: 'Relay events',
          selectable: true,
          defaultValue: 'sync-b',
          items: INSPECTABLE_EVENTS,
        }),
    },
    {
      id: 'timeline-passive',
      title: 'Read-only history',
      description: 'Review the log without selecting an entry.',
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
              detail: 'The source omitted the time.',
              tone: 'neutral',
            },
          ],
        }),
    },
    {
      id: 'timeline-density',
      title: 'Compact and regular',
      description: 'Compare the spacing of the same three events.',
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
