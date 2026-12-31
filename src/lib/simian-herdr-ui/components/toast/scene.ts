/**
 * Kitchen-sink catalogue scenes for `toast`, demonstrating a non-interrupting
 * transient stack beside an active task control, an interactive queue trigger
 * spawning and dismissing outcomes, and compact density alongside a persistent
 * non-dismissible status toast.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import type { KitHost } from '../../adapter/host.ts';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitTone } from '../../skins/contract.ts';
import { renderButton } from '../button/button.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderToast, renderToastRegion } from './toast.ts';

interface QueuedToastItem {
  readonly id: string;
  readonly tone: KitTone;
  readonly title: string;
  readonly description: string;
  readonly timestamp: string;
}

interface InteractiveQueueState {
  nextSeq: number;
  items: QueuedToastItem[];
}

const queueByHost = new WeakMap<KitHost, InteractiveQueueState>();

export const TOAST_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'toast',
  title: 'Toast',
  category: 'layers-and-collections',
  summary: 'Announce a transient outcome without interrupting the current task.',
  parts: ['root', 'symbol', 'content', 'title', 'description', 'timestamp', 'action', 'dismiss'],
  scenes: [
    {
      id: 'toast-non-interrupting-stack',
      title: 'Non-interrupting stack',
      description:
        'Success, warning with Undo, and failure outcomes announce beside an active task without taking focus.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return h_flex()
          .id('scene-toast-non-interrupting-stack')
          .w_full()
          .gap(tokens.space.s16)
          .items_start()
          .children([
            v_flex()
              .id('sink-toast-active-task')
              .flex_grow(tokens.space.s1)
              .p(tokens.space.s12)
              .gap(tokens.space.s8)
              .bg(tokens.colors.surface)
              .border(tokens.stroke.hairline)
              .border_color(tokens.colors.border)
              .rounded(tokens.radius.sm)
              .children([
                div()
                  .id('sink-toast-task-heading')
                  .text_size(tokens.fontSize.title)
                  .font_weight(tokens.fontWeight.semibold)
                  .text_color(tokens.colors.foreground)
                  .child('Active workspace task'),
                div()
                  .id('sink-toast-task-copy')
                  .text_size(tokens.fontSize.sm)
                  .text_color(tokens.colors.soft)
                  .whitespace_normal()
                  .child(
                    'Focus stays on this task control while transient outcomes appear beside it.',
                  ),
                renderButton(ctx, {
                  id: 'sink-toast-task-control',
                  label: 'Continue editing',
                  variant: 'solid',
                  tone: 'accent',
                }),
              ]),
            renderToastRegion(ctx, {
              id: 'sink-toast-stack-region',
              maxVisible: 3,
              ariaLabel: 'Recent outcomes',
              items: [
                {
                  id: 'sink-toast-success',
                  tone: 'success',
                  title: 'Snapshot saved',
                  description: 'Workspace configuration written to disk.',
                  timestamp: '14:02:11',
                },
                {
                  id: 'sink-toast-warning',
                  tone: 'warning',
                  title: 'Rule archived',
                  description: 'The rule was removed from the active schedule.',
                  timestamp: '14:02:14',
                  actionLabel: 'Undo',
                  onAction: () => {},
                },
                {
                  id: 'sink-toast-danger',
                  tone: 'danger',
                  title: 'Sync failed',
                  description:
                    'Remote host closed the connection before acknowledging the final packet.',
                  timestamp: '14:02:18',
                },
              ],
            }),
          ]);
      },
    },
    {
      id: 'toast-interactive-queue',
      title: 'Interactive queue',
      description: 'Spawn and dismiss bounded transient outcomes from trigger buttons.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens, host } = resolveRenderEnvironment(ctx);
        const state = resolveQueueState(host);

        const enqueue = (tone: KitTone, title: string, description: string): void => {
          const seq = state.nextSeq;
          state.nextSeq += 1;
          const seconds = String(20 + (seq % 40)).padStart(2, '0');
          state.items = [
            {
              id: `sink-toast-q-${seq}`,
              tone,
              title: `${title} #${seq}`,
              description,
              timestamp: `14:03:${seconds}`,
            },
            ...state.items,
          ];
        };

        const dismissById = (targetId: string): void => {
          state.items = state.items.filter((entry) => entry.id !== targetId);
        };

        return v_flex()
          .id('scene-toast-interactive-queue')
          .w_full()
          .gap(tokens.space.s12)
          .children([
            h_flex()
              .id('sink-toast-queue-triggers')
              .gap(tokens.space.s8)
              .items_center()
              .children([
                renderButton(ctx, {
                  id: 'sink-toast-trigger-info',
                  label: 'Announce status',
                  variant: 'outline',
                  tone: 'info',
                  onPress: () => {
                    enqueue(
                      'info',
                      'Build indexed',
                      'Symbol tables refreshed across active files.',
                    );
                  },
                }),
                renderButton(ctx, {
                  id: 'sink-toast-trigger-warning',
                  label: 'Announce warning',
                  variant: 'outline',
                  tone: 'warning',
                  onPress: () => {
                    enqueue(
                      'warning',
                      'Latency elevated',
                      'Background sync took longer than expected.',
                    );
                  },
                }),
                renderButton(ctx, {
                  id: 'sink-toast-trigger-clear',
                  label: 'Dismiss all',
                  variant: 'ghost',
                  onPress: () => {
                    state.items = [];
                  },
                }),
              ]),
            renderToastRegion(ctx, {
              id: 'sink-toast-queue-region',
              maxVisible: 3,
              ariaLabel: 'Queued outcomes',
              items: state.items.map((entry) => ({
                id: entry.id,
                tone: entry.tone,
                title: entry.title,
                description: entry.description,
                timestamp: entry.timestamp,
                onDismiss: () => {
                  dismissById(entry.id);
                },
              })),
            }),
          ]);
      },
    },
    {
      id: 'toast-compact-and-persistent',
      title: 'Compact and persistent',
      description: 'Compare compact density with a persistent non-dismissible status toast.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-toast-compact-and-persistent')
          .w_full()
          .gap(tokens.space.s10)
          .children([
            renderToast(ctx, {
              id: 'sink-toast-compact',
              tone: 'info',
              density: 'compact',
              title: 'Compact update',
              description: 'Indexed 128 workspace symbols in 42 ms.',
              timestamp: '14:04:01',
            }),
            renderToast(ctx, {
              id: 'sink-toast-persistent',
              tone: 'neutral',
              dismissible: false,
              title: 'Background sync active',
              description:
                'Changes are being mirrored to the remote workspace. This status remains visible until syncing finishes.',
              timestamp: '14:04:05',
            }),
          ]);
      },
    },
  ],
};

function createInitialQueueState(): InteractiveQueueState {
  return {
    nextSeq: 2,
    items: [
      {
        id: 'sink-toast-q-1',
        tone: 'success',
        title: 'Build indexed #1',
        description: 'Workspace checks passed with zero warnings.',
        timestamp: '14:03:10',
      },
    ],
  };
}

function resolveQueueState(host: KitHost | undefined): InteractiveQueueState {
  if (host === undefined) {
    return createInitialQueueState();
  }
  const existing = queueByHost.get(host);
  if (existing !== undefined) {
    return existing;
  }
  const created = createInitialQueueState();
  queueByHost.set(host, created);
  return created;
}
