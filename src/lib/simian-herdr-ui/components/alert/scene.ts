/**
 * Kitchen-sink catalogue scenes for `alert`, comparing routine status notices
 * against urgent warning and danger alerts, long wrapping messages with
 * separate Retry and Dismiss buttons, and compact vs regular density.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderAlert } from './alert.ts';

export const ALERT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'alert',
  title: 'Alert',
  category: 'basics',
  summary:
    'Inline status and alert notice with a 2px tone edge rule, matching 16px leading mark, wrapping body copy, and separate recovery actions.',
  parts: ['root', 'toneMark', 'content', 'heading', 'message', 'actions', 'spinner'],
  scenes: [
    {
      id: 'alert-tones-and-urgency',
      title: 'Routine Info vs Urgent Warning and Danger',
      description:
        'Routine info, accent, success, and neutral notices expose role="status"; warning, danger, and urgent notices expose role="alert".',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-alert-tones-and-urgency')
          .w_full()
          .gap(tokens.space.s8)
          .children([
            renderAlert(ctx, {
              id: 'sink-alert-info',
              tone: 'info',
              heading: 'Telemetry Synchronized',
              message: 'Routine status update from the local worker pool. No action is required.',
            }),
            renderAlert(ctx, {
              id: 'sink-alert-success',
              tone: 'success',
              heading: 'Deployment Verified',
              message: 'All build checks and smoke probes completed cleanly across three targets.',
            }),
            renderAlert(ctx, {
              id: 'sink-alert-accent',
              tone: 'accent',
              heading: 'New Build Ready',
              message: 'An updated kit revision is staged and ready to inspect.',
            }),
            renderAlert(ctx, {
              id: 'sink-alert-neutral',
              tone: 'neutral',
              message: 'Background indexing paused while battery saver mode is active.',
            }),
            renderAlert(ctx, {
              id: 'sink-alert-warning',
              tone: 'warning',
              heading: 'Queue Latency Elevated',
              message: 'Two relay nodes exceeded the 400ms heartbeat threshold.',
            }),
            renderAlert(ctx, {
              id: 'sink-alert-danger',
              tone: 'danger',
              heading: 'Replication Halted',
              message: 'Primary storage quota reached 100%; incoming writes are paused.',
            }),
          ]);
      },
    },
    {
      id: 'alert-wrapping-and-actions',
      title: 'Long Wrapping Message with Recovery Actions',
      description:
        'Multi-line wrapping body text paired with separate focusable Retry and Dismiss buttons, plus an active pending state.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-alert-wrapping-and-actions')
          .w_full()
          .gap(tokens.space.s10)
          .children([
            renderAlert(ctx, {
              id: 'sink-alert-long-actions',
              tone: 'danger',
              heading: 'Connection to Remote Host Lost',
              message:
                'The workspace stream dropped after three consecutive keepalive timeouts while transferring diagnostic logs. Retry to re-establish the session from the last acknowledged checkpoint, or dismiss this notice to continue inspecting cached snapshots locally.',
              onRetry: () => {},
              onDismiss: () => {},
            }),
            renderAlert(ctx, {
              id: 'sink-alert-pending-retry',
              tone: 'warning',
              heading: 'Reconnecting Workspace Stream',
              message: 'Attempting to restore the remote channel while preserving pending edits.',
              pending: true,
              retryDisabled: true,
              onRetry: () => {},
              onDismiss: () => {},
            }),
          ]);
      },
    },
    {
      id: 'alert-density-comparison',
      title: 'Compact vs Regular Density',
      description:
        'Compares 10px compact padding and tighter gaps against 12px regular padding with recovery actions.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-alert-density-comparison')
          .w_full()
          .gap(tokens.space.s10)
          .children([
            renderAlert(ctx, {
              id: 'sink-alert-density-compact',
              tone: 'info',
              density: 'compact',
              heading: 'Compact Density (10px Padding)',
              message: 'Dense inline notice for narrow sidebars and telemetry strips.',
              onDismiss: () => {},
            }),
            renderAlert(ctx, {
              id: 'sink-alert-density-regular',
              tone: 'warning',
              density: 'regular',
              heading: 'Regular Density (12px Padding)',
              message: 'Standard inline notice for primary panels and review workflows.',
              onRetry: () => {},
              onDismiss: () => {},
            }),
          ]);
      },
    },
  ],
};
