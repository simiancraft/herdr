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
  summary: 'Show a status update or explain how to resolve a problem.',
  parts: ['root', 'toneMark', 'content', 'heading', 'message', 'actions', 'spinner'],
  scenes: [
    {
      id: 'alert-tones-and-urgency',
      title: 'Status and urgency',
      description: 'Compare routine updates with warnings and errors.',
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
              heading: 'Telemetry updated',
              message: 'All workers have reported in.',
            }),
            renderAlert(ctx, {
              id: 'sink-alert-success',
              tone: 'success',
              heading: 'Deployment verified',
              message: 'All three targets passed the checks.',
            }),
            renderAlert(ctx, {
              id: 'sink-alert-accent',
              tone: 'accent',
              heading: 'Build ready',
              message: 'A new build is ready for review.',
            }),
            renderAlert(ctx, {
              id: 'sink-alert-neutral',
              tone: 'neutral',
              message: 'Indexing paused to save battery.',
            }),
            renderAlert(ctx, {
              id: 'sink-alert-warning',
              tone: 'warning',
              heading: 'Slow responses',
              message: 'Two servers took more than 400 ms to respond.',
            }),
            renderAlert(ctx, {
              id: 'sink-alert-danger',
              tone: 'danger',
              heading: 'Replication paused',
              message: 'Storage is full. Free up space to resume writes.',
            }),
          ]);
      },
    },
    {
      id: 'alert-wrapping-and-actions',
      title: 'Recovery actions',
      description: 'A long message wraps beside Retry and Dismiss.',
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
              heading: 'Connection lost',
              message:
                'The connection timed out three times while copying logs. Retry to resume the transfer where it stopped, or dismiss this message to keep reviewing saved logs offline.',
              onRetry: () => {},
              onDismiss: () => {},
            }),
            renderAlert(ctx, {
              id: 'sink-alert-pending-retry',
              tone: 'warning',
              heading: 'Reconnecting',
              message: 'Your pending edits are safe.',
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
      title: 'Alert spacing',
      description: 'Compare compact and regular alerts with an action.',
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
              heading: 'Compact',
              message: 'The last sync finished a minute ago.',
              onDismiss: () => {},
            }),
            renderAlert(ctx, {
              id: 'sink-alert-density-regular',
              tone: 'warning',
              density: 'regular',
              heading: 'Regular',
              message: 'The last sync failed. Try again.',
              onRetry: () => {},
              onDismiss: () => {},
            }),
          ]);
      },
    },
  ],
};
