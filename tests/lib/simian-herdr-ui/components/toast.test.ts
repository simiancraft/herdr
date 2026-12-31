import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Context } from 'gpui-kit';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { h_flex } = await import('gpui-base');
const { div } = await import('gpui-kit');
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { TOAST_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/toast/scene.ts'
);
const { createToastController, renderToast, renderToastRegion, toastPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/toast/toast.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { READOUT_FONT, resolveKitTokens } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const {
  accessibleNameOf,
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

import type {
  ToastChangeReason,
  ToastController,
  ToastRegionOptions,
  ToastRegionPlacement,
  ToastRenderOptions,
  ToastRole,
} from '../../../../src/lib/simian-herdr-ui/components/toast/toast.ts';

interface ControllableScheduleHarness {
  readonly cx: Context;
  readonly sleepDelays: number[];
  readonly cancelCount: () => number;
  readonly notifyCount: () => number;
  readonly flushNext: () => Promise<void>;
}

function createScheduleHarness(): ControllableScheduleHarness {
  const sleepDelays: number[] = [];
  const pendingResolvers: Array<() => void> = [];
  let cancels = 0;
  let notifies = 0;

  const cx = {
    ...makeFakeContext(),
    notify: () => {
      notifies += 1;
    },
    spawn: (body: (asyncCx: unknown) => Promise<void>) => {
      let done = false;
      const asyncCx = {
        notify: () => {
          notifies += 1;
        },
        sleep: (ms?: number) => {
          sleepDelays.push(ms ?? 0);
          return new Promise<void>((resolve) => {
            pendingResolvers.push(() => {
              resolve();
            });
          });
        },
      };
      body(asyncCx)
        .finally(() => {
          done = true;
        })
        .catch(() => {});
      return {
        cancel: () => {
          cancels += 1;
          done = true;
        },
        is_done: () => done,
      };
    },
  } as unknown as Context;

  return {
    cx,
    sleepDelays,
    cancelCount: () => cancels,
    notifyCount: () => notifies,
    flushNext: async () => {
      const next = pendingResolvers.shift();
      next?.();
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

describe('components/toast', () => {
  test('maps routine tones to role="status" and urgent tones to role="alert" with matching live politeness', () => {
    const routineTones = ['neutral', 'info', 'accent', 'success'] as const;
    for (const tone of routineTones) {
      const view = mountKit((ctx) =>
        renderToast(ctx, {
          id: `toast-${tone}`,
          tone,
          title: `${tone} outcome`,
          description: 'Routine announcement.',
        }),
      );
      try {
        const root = view.root();
        const role: ToastRole | undefined = roleOfNode(root) as ToastRole | undefined;
        expect(role).toBe('status');
        expect(gpuiRoleOfNode(root)).toBe('status');
        expect(attrOfNode(root, 'aria-live')).toBe('polite');
        expect(attrOfNode(root, 'data-tone')).toBe(tone);
        expect(attrOfNode(root, 'data-state')).toBe('open');
        expect(tabStopInfoOf(root)).toEqual({ tabIndex: null, tabStop: false });
      } finally {
        view.dispose();
      }
    }

    const urgentCases = [
      { id: 'toast-warning', tone: 'warning' as const, urgent: undefined },
      { id: 'toast-danger', tone: 'danger' as const, urgent: undefined },
      { id: 'toast-urgent-info', tone: 'info' as const, urgent: true },
    ];
    for (const item of urgentCases) {
      const view = mountKit((ctx) =>
        renderToast(ctx, {
          id: item.id,
          tone: item.tone,
          urgent: item.urgent,
          title: 'Urgent outcome',
          description: 'Requires operator awareness.',
        }),
      );
      try {
        const root = view.root();
        expect(roleOfNode(root)).toBe('alert');
        expect(gpuiRoleOfNode(root)).toBe('alert');
        expect(attrOfNode(root, 'aria-live')).toBe('assertive');
      } finally {
        view.dispose();
      }
    }

    expect(toastPrimitive.definitionName).toBe('toast');
  });

  test('never steals keyboard focus when a toast mounts beside a focused task control', () => {
    let showToast = false;
    const view = mountKit((ctx) =>
      h_flex()
        .id('task-and-toasts')
        .children([
          renderButton(ctx, {
            id: 'active-task-btn',
            label: 'Continue editing',
          }),
          renderToastRegion(ctx, {
            id: 'task-toast-region',
            maxVisible: 3,
            items: showToast
              ? [
                  {
                    id: 'mounted-toast',
                    tone: 'warning',
                    title: 'Sync warning',
                    description: 'Retrying in background.',
                    actionLabel: 'Undo',
                    onAction: () => {},
                  },
                ]
              : [],
          }),
        ]),
    );

    try {
      view.focus('active-task-btn');
      expect(view.focusedId()).toBe('active-task-btn');
      expect(view.host.focusedPartAddress()).toBe('active-task-btn:root');

      showToast = true;
      view.rerender();

      expect(findNodeById(view.root(), 'mounted-toast')).not.toBeNull();
      expect(view.focusedId()).toBe('active-task-btn');
      expect(view.host.focusedPartAddress()).toBe('active-task-btn:root');

      const toastRoot = findNodeById(view.root(), 'mounted-toast');
      expect(toastRoot).not.toBeNull();
      if (toastRoot !== null) {
        expect(tabStopInfoOf(toastRoot)).toEqual({ tabIndex: null, tabStop: false });
      }
    } finally {
      view.dispose();
    }
  });

  test('renders opaque floating surface, 1px edge border, 2px tone left edgeRule, distinct tone symbols, wrapping copy, monospace timestamp, densities, and dismiss focus ring', () => {
    const tokens = resolveKitTokens();
    const expectedByTone = {
      neutral: { glyph: '●', color: tokens.colors.soft },
      info: { glyph: 'ℹ', color: tokens.colors.info },
      accent: { glyph: '◆', color: tokens.colors.accent },
      success: { glyph: '✓', color: tokens.colors.success },
      warning: { glyph: '!', color: tokens.colors.warning },
      danger: { glyph: '×', color: tokens.colors.danger },
    } as const;

    const seenGlyphs = new Set<string>();
    for (const [tone, expected] of Object.entries(expectedByTone)) {
      const typedTone = tone as keyof typeof expectedByTone;
      const view = mountKit((ctx) =>
        renderToast(ctx, {
          id: `toast-skin-${typedTone}`,
          tone: typedTone,
          title: 'Outcome',
          description: 'Detailed wrapping notification text for verification.',
          timestamp: '14:02:11',
        }),
      );
      try {
        const root = view.root();
        expect(readLastCallArg(root, 'bg')).toBe(tokens.colors.popover);
        expect(readLastCallArg(root, 'border')).toBe(tokens.stroke.hairline);
        expect(readLastCallArg(root, 'border_color')).toBe(tokens.colors.edge);

        const leftEdge = findNodeById(root, `toast-skin-${typedTone}-edge-left`);
        expect(leftEdge).not.toBeNull();
        if (leftEdge !== null) {
          expect(readLastCallArg(leftEdge, 'w')).toBe(tokens.stroke.strong);
          expect(readLastCallArg(leftEdge, 'bg')).toBe(expected.color);
        }

        const symbol = findNodeById(root, `toast-skin-${typedTone}-symbol`);
        expect(symbol).not.toBeNull();
        if (symbol !== null) {
          expect(roleOfNode(symbol)).toBe('presentation');
          expect(attrOfNode(symbol, 'aria-hidden')).toBe('true');
          const glyphText = collectNodeText(symbol).join('');
          expect(glyphText).toBe(expected.glyph);
          seenGlyphs.add(glyphText);
        }

        const desc = findNodeById(root, `toast-skin-${typedTone}-description`);
        expect(desc).not.toBeNull();
        if (desc !== null) {
          expect(desc.calls.some((call) => call.method === 'whitespace_normal')).toBe(true);
        }

        const ts = findNodeById(root, `toast-skin-${typedTone}-timestamp`);
        expect(ts).not.toBeNull();
        if (ts !== null) {
          expect(roleOfNode(ts)).toBe('time');
          expect(readLastCallArg(ts, 'font_family')).toBe(READOUT_FONT);
          expect(collectNodeText(ts)).toEqual(['14:02:11']);
        }
      } finally {
        view.dispose();
      }
    }
    expect(seenGlyphs.size).toBe(6);

    const compactStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'toast',
      part: 'root',
      density: 'compact',
    });
    const regularStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'toast',
      part: 'root',
      density: 'regular',
    });
    expect(compactStyle.padding).toEqual({ x: tokens.space.s10, y: tokens.space.s8 });
    expect(regularStyle.padding).toEqual({ x: tokens.space.s12, y: tokens.space.s10 });

    const dismissView = mountKit((ctx) =>
      renderToast(ctx, {
        id: 'toast-focus-ring',
        tone: 'info',
        title: 'Inspect dismiss ring',
      }),
    );
    try {
      dismissView.focus('toast-focus-ring-dismiss');
      expect(
        findNodeById(dismissView.root(), 'toast-focus-ring-dismiss-focus-ring'),
      ).not.toBeNull();
    } finally {
      dismissView.dispose();
    }
  });

  test('fires action and dismiss button callbacks, honors dismissible=false, and supports custom actionZone', () => {
    const events: string[] = [];
    const view = mountKit((ctx) =>
      renderToast(ctx, {
        id: 'toast-interactive',
        tone: 'warning',
        title: 'Rule archived',
        description: 'Undo restores the rule immediately.',
        actionLabel: 'Undo',
        onAction: (details) => {
          events.push(`action:${details.source}`);
        },
        onDismiss: (details) => {
          events.push(`dismiss:${details.reason}:${details.source}`);
        },
      }),
    );

    try {
      const root = view.root();
      expect(accessibleNameOf(root, root)).toBe('Rule archived');

      const actionBtn = findNodeById(root, 'toast-interactive-action-btn');
      const dismissBtn = findNodeById(root, 'toast-interactive-dismiss');
      expect(actionBtn).not.toBeNull();
      expect(dismissBtn).not.toBeNull();
      if (actionBtn === null || dismissBtn === null) return;

      expect(gpuiRoleOfNode(actionBtn)).toBe('button');
      expect(gpuiRoleOfNode(dismissBtn)).toBe('button');
      expect(attrOfNode(dismissBtn, 'aria-label')).toBe('Dismiss notification');
      expect(collectNodeText(dismissBtn)).toEqual(['×']);

      view.click('toast-interactive-action-btn');
      view.focus('toast-interactive-dismiss');
      view.pressKey('Enter');

      expect(events).toEqual(['action:pointer', 'dismiss:close-press:keyboard']);
      expect(findNodesBySlot(view.root(), 'toast')).toEqual([]);
    } finally {
      view.dispose();
    }

    const persistentView = mountKit((ctx) =>
      renderToast(ctx, {
        id: 'toast-persistent',
        tone: 'neutral',
        dismissible: false,
        title: 'Sync active',
        actionZone: div().id('toast-custom-action-zone').child('Inspect'),
      }),
    );

    try {
      expect(findNodeById(persistentView.root(), 'toast-persistent-dismiss')).toBeNull();
      expect(findNodeById(persistentView.root(), 'toast-custom-action-zone')).not.toBeNull();
    } finally {
      persistentView.dispose();
    }
  });

  test('supports controlled open, cancelable onOpenChange and onDismiss, controller API, and bounded renderToastRegion', () => {
    const controller: ToastController = createToastController();
    let controlledOpen = true;
    let cancelOpenChange = true;
    let cancelDismiss = false;
    const changeLog: Array<{ open: boolean; reason: ToastChangeReason }> = [];

    const controlledView = mountKit((ctx) =>
      renderToast(ctx, {
        id: 'toast-controlled',
        tone: 'info',
        title: 'Controlled toast',
        open: controlledOpen,
        controller,
        onDismiss: (details) => {
          if (cancelDismiss) details.cancel();
        },
        onOpenChange: (nextOpen, details) => {
          changeLog.push({ open: nextOpen, reason: details.reason });
          if (cancelOpenChange) {
            details.cancel();
            return;
          }
          controlledOpen = nextOpen;
        },
      }),
    );

    try {
      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(controller.call((api) => api.dismiss())).toBe(false);
      expect(controlledOpen).toBe(true);

      cancelOpenChange = false;
      cancelDismiss = true;
      expect(controller.call((api) => api.close())).toBe(false);
      expect(controlledOpen).toBe(true);

      cancelDismiss = false;
      expect(controller.call((api) => api.close())).toBe(true);
      expect(controlledOpen).toBe(false);
      controlledView.rerender();
      expect(findNodesBySlot(controlledView.root(), 'toast')).toEqual([]);

      expect(controller.call((api) => api.open())).toBe(true);
      expect(controlledOpen).toBe(true);
      controlledView.rerender();
      expect(findNodesBySlot(controlledView.root(), 'toast').length).toBe(1);
      expect(changeLog.length).toBeGreaterThanOrEqual(3);
    } finally {
      controlledView.dispose();
    }

    const placements: readonly ToastRegionPlacement[] = [
      'top-right',
      'top-left',
      'bottom-right',
      'bottom-left',
    ];
    for (const placement of placements) {
      const items: ToastRenderOptions[] = [
        { id: `r-${placement}-1`, title: 'One', open: false },
        { id: `r-${placement}-2`, title: 'Two' },
        { id: `r-${placement}-3`, title: 'Three' },
        { id: `r-${placement}-4`, title: 'Four' },
      ];
      const regionOptions: ToastRegionOptions = {
        id: `region-${placement}`,
        items,
        maxVisible: 2,
        floating: true,
        placement,
      };
      const regionView = mountKit((ctx) => renderToastRegion(ctx, regionOptions));
      try {
        const root = regionView.root();
        expect(gpuiRoleOfNode(root)).toBe('region');
        const expectedInset = resolveKitTokens().space.s16;
        const [vEdge, hEdge] = placement.split('-') as ['top' | 'bottom', 'left' | 'right'];
        expect(readLastCallArg(root, vEdge)).toBe(expectedInset);
        expect(readLastCallArg(root, hEdge)).toBe(expectedInset);
        const visibleToasts = findNodesBySlot(root, 'toast');
        expect(visibleToasts.map((node) => node.idName)).toEqual([
          `r-${placement}-2`,
          `r-${placement}-3`,
        ]);
      } finally {
        regionView.dispose();
      }
    }
  });

  test('schedules auto-dismiss exclusively via KitHost.schedule, pauses and cancels on hover or focus-within, and resumes on hover leave', async () => {
    const toastSource = readFileSync(
      join(import.meta.dir, '../../../../src/lib/simian-herdr-ui/components/toast/toast.ts'),
      'utf8',
    );
    expect(/\b(?:setTimeout|setInterval|clearTimeout|clearInterval)\b/.test(toastSource)).toBe(
      false,
    );

    const harness = createScheduleHarness();
    const dismissReasons: ToastChangeReason[] = [];
    const controller = createToastController();

    const view = mountKit((ctx) =>
      renderToast(ctx, {
        id: 'toast-auto',
        tone: 'success',
        title: 'Export finished',
        durationMs: 3500,
        cx: harness.cx,
        controller,
        onDismiss: (details) => {
          dismissReasons.push(details.reason);
        },
      }),
    );

    try {
      // Initial mount scheduled exactly one host task for 3500 ms.
      expect(harness.sleepDelays).toEqual([3500]);
      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(controller.call((api) => api.isPaused())).toBe(false);

      // Hovering pauses auto-dismiss and cancels the active scheduled Task.
      const hoverHandler = readLastCallArg(view.root(), 'on_hover') as
        | ((hovered: boolean, cx: Context) => void)
        | undefined;
      expect(typeof hoverHandler).toBe('function');

      hoverHandler?.(true, harness.cx);
      expect(harness.cancelCount()).toBe(1);
      expect(controller.call((api) => api.isPaused())).toBe(true);
      expect(controller.call((api) => api.isHovered())).toBe(true);

      // Flushing the canceled sleep must NOT dismiss the hovered toast.
      await harness.flushNext();
      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(dismissReasons).toEqual([]);

      // Leaving hover resumes auto-dismiss by scheduling a fresh Task via KitHost.schedule.
      hoverHandler?.(false, harness.cx);
      expect(controller.call((api) => api.isPaused())).toBe(false);
      expect(harness.sleepDelays).toEqual([3500, 3500]);

      // Focusing inside the toast (dismiss button) also pauses and cancels the Task.
      view.focus('toast-auto-dismiss');
      expect(controller.call((api) => api.isFocusWithin())).toBe(true);
      expect(controller.call((api) => api.isPaused())).toBe(true);
      expect(harness.cancelCount()).toBe(2);

      await harness.flushNext();
      expect(controller.call((api) => api.isOpen())).toBe(true);

      // Moving focus out of the toast resumes auto-dismiss and timeout closes it.
      view.host.blurPart('toast-auto:dismiss');
      view.rerender();
      expect(controller.call((api) => api.isFocusWithin())).toBe(false);
      expect(harness.sleepDelays).toEqual([3500, 3500, 3500]);

      await harness.flushNext();
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(dismissReasons).toEqual(['timeout']);
      view.rerender();
      expect(findNodesBySlot(view.root(), 'toast')).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('renders all TOAST_CATALOGUE_ENTRY scenes cleanly and supports interactive queue spawn and dismiss', () => {
    expect(TOAST_CATALOGUE_ENTRY.id).toBe('toast');
    expect(TOAST_CATALOGUE_ENTRY.title).toBe('Toast');
    expect(TOAST_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(TOAST_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of TOAST_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(view.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }

    const queueScene = TOAST_CATALOGUE_ENTRY.scenes[1];
    expect(queueScene).toBeDefined();
    if (queueScene === undefined) return;

    const queueView = mountKit((ctx) => queueScene.render(ctx));
    try {
      expect(findNodesBySlot(queueView.root(), 'toast').length).toBe(1);

      queueView.click('sink-toast-trigger-info');
      expect(findNodesBySlot(queueView.root(), 'toast').length).toBe(2);

      queueView.click('sink-toast-trigger-warning');
      expect(findNodesBySlot(queueView.root(), 'toast').length).toBe(3);

      // Enqueueing a 4th item remains bounded to maxVisible = 3.
      queueView.click('sink-toast-trigger-info');
      expect(findNodesBySlot(queueView.root(), 'toast').length).toBe(3);

      queueView.click('sink-toast-trigger-clear');
      expect(findNodesBySlot(queueView.root(), 'toast').length).toBe(0);
    } finally {
      queueView.dispose();
    }
  });
});
