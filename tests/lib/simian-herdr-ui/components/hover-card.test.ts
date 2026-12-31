import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Context } from 'gpui-kit';
import type { PopupChangeReason } from '../../../../src/lib/simian-herdr-ui/behaviors/popup.ts';
import type {
  HoverCardController,
  HoverCardRenderOptions,
  HoverCardTriggerRole,
} from '../../../../src/lib/simian-herdr-ui/components/hover-card/hover-card.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { h_flex } = await import('gpui-base');
const { div } = await import('gpui-kit');
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { createHoverCardController, hoverCardPrimitive, renderHoverCard } = await import(
  '../../../../src/lib/simian-herdr-ui/components/hover-card/hover-card.ts'
);
const { HOVER_CARD_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/hover-card/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

interface DeferredSleep {
  readonly delayMs: number;
  readonly resolve: () => void;
  canceled: boolean;
}

function createManualScheduleContext(onNotify: () => void): {
  readonly cx: Context;
  readonly sleeps: DeferredSleep[];
} {
  const sleeps: DeferredSleep[] = [];
  const cx = {
    ...makeFakeContext(),
    notify: onNotify,
    spawn: (fn: (asyncCx: unknown) => Promise<void>) => {
      let currentSleep: DeferredSleep | null = null;
      const asyncCx = {
        notify: onNotify,
        sleep: (ms?: number) =>
          new Promise<void>((resolve) => {
            currentSleep = { delayMs: ms ?? 0, resolve, canceled: false };
            sleeps.push(currentSleep);
          }),
      };
      fn(asyncCx).catch(() => {});
      return {
        cancel: () => {
          if (currentSleep !== null) {
            currentSleep.canceled = true;
          }
        },
        is_done: () => false,
      };
    },
  } as unknown as Context;
  return { cx, sleeps };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('components/hover-card', () => {
  test('renders closed at rest, supports button and link triggers, and opens immediately when openDelayMs is 0', () => {
    const events: Array<{ open: boolean; reason: PopupChangeReason; source: string }> = [];
    const roleChoice: HoverCardTriggerRole = 'link';
    const renderOpts: HoverCardRenderOptions = {
      id: 'hc-immediate',
      triggerRole: roleChoice,
      triggerLabel: 'Kepler-442b',
      openDelayMs: 0,
      closeDelayMs: 0,
      eyebrow: 'NODE',
      title: 'Kepler-442b',
      subtitle: 'Sector 04',
      description: 'Orbital relay telemetry nominal.',
      inspectLabel: 'Open full dossier',
      onOpenChange: (open, details) => {
        events.push({ open, reason: details.reason, source: details.source });
      },
    };
    const view = mountKit((ctx) => renderHoverCard(ctx, renderOpts));

    try {
      expect(hoverCardPrimitive.definitionName).toBe('hover-card');
      const root = view.root();
      expect(attrOfNode(root, 'data-state')).toBe('closed');
      expect(findNodeById(root, 'hc-immediate-surface')).toBeNull();

      const trigger = findNodeById(root, 'hc-immediate-trigger');
      expect(trigger).not.toBeNull();
      if (trigger === null) return;
      expect(roleOfNode(trigger)).toBe('link');
      expect(gpuiRoleOfNode(trigger)).toBe('link');
      expect(attrOfNode(trigger, 'aria-expanded')).toBe('false');
      expect(attrOfNode(trigger, 'aria-controls')).toBeUndefined();
      expect(tabStopInfoOf(trigger)).toEqual({ tabIndex: 0, tabStop: true });

      const triggerHover = readLastCallArg(trigger, 'on_hover') as
        | ((hovered: boolean, cx: Context) => void)
        | undefined;
      expect(typeof triggerHover).toBe('function');

      let notifyCount = 0;
      const fakeCx = {
        ...makeFakeContext(),
        notify: () => {
          notifyCount += 1;
        },
      } as unknown as Context;

      triggerHover?.(true, fakeCx);
      expect(notifyCount).toBe(1);
      view.rerender();

      const surface = findNodeById(view.root(), 'hc-immediate-surface');
      expect(surface).not.toBeNull();
      if (surface === null) return;
      expect(roleOfNode(surface)).toBe('dialog');
      expect(gpuiRoleOfNode(surface)).toBe('dialog');
      expect(attrOfNode(surface, 'aria-modal')).toBe('false');
      expect(attrOfNode(surface, 'aria-labelledby')).toBe('hc-immediate-title');
      expect(collectNodeText(surface)).toContain('Kepler-442b');
      expect(collectNodeText(surface)).toContain('Open full dossier');

      const openTrigger = findNodeById(view.root(), 'hc-immediate-trigger');
      expect(openTrigger !== null ? attrOfNode(openTrigger, 'aria-expanded') : null).toBe('true');
      expect(openTrigger !== null ? attrOfNode(openTrigger, 'aria-controls') : null).toBe(
        'hc-immediate-surface',
      );

      checkPattern(view, 'dialog');

      expect(events).toEqual([
        { open: true, reason: 'hover-open', source: 'pointer' },
        { open: false, reason: 'escape-key', source: 'keyboard' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('schedules openDelayMs and closeDelayMs exclusively via KitHost.schedule with zero setTimeout and cancels pending tasks on re-entry', async () => {
    const sourcePath = join(
      import.meta.dir,
      '../../../../src/lib/simian-herdr-ui/components/hover-card/hover-card.ts',
    );
    const sourceText = readFileSync(sourcePath, 'utf8');
    expect(/\b(?:setTimeout|setInterval|clearTimeout|clearInterval)\s*\(/.test(sourceText)).toBe(
      false,
    );

    const originalSetTimeout = globalThis.setTimeout;
    let jsTimerCalls = 0;
    (globalThis as Record<string, unknown>).setTimeout = (...args: unknown[]) => {
      jsTimerCalls += 1;
      return (originalSetTimeout as (...a: unknown[]) => unknown)(...args);
    };

    const view = mountKit((ctx) =>
      renderHoverCard(ctx, {
        id: 'hc-delay',
        triggerLabel: 'Vega Beacon',
        title: 'Vega Beacon',
        subtitle: 'Telemetry summary',
        inspectLabel: 'Inspect subject',
      }),
    );

    try {
      let notifyCount = 0;
      const { cx, sleeps } = createManualScheduleContext(() => {
        notifyCount += 1;
        view.rerender();
      });

      const getTriggerHover = () => {
        const node = findNodeById(view.root(), 'hc-delay-trigger');
        return node !== null
          ? (readLastCallArg(node, 'on_hover') as ((h: boolean, c: Context) => void) | undefined)
          : undefined;
      };
      const getSurfaceHover = () => {
        const node = findNodeById(view.root(), 'hc-delay-surface');
        return node !== null
          ? (readLastCallArg(node, 'on_hover') as ((h: boolean, c: Context) => void) | undefined)
          : undefined;
      };

      // Hover trigger, then leave before default 180ms open delay fires -> task cancels, never opens.
      getTriggerHover()?.(true, cx);
      expect(sleeps.length).toBe(1);
      expect(sleeps[0]?.delayMs).toBe(180);
      expect(findNodeById(view.root(), 'hc-delay-surface')).toBeNull();

      getTriggerHover()?.(false, cx);
      expect(sleeps[0]?.canceled).toBe(true);
      sleeps[0]?.resolve();
      await flushMicrotasks();
      expect(findNodeById(view.root(), 'hc-delay-surface')).toBeNull();

      // Hover trigger again and let default 180ms open delay fire -> card opens.
      getTriggerHover()?.(true, cx);
      expect(sleeps.length).toBe(2);
      expect(sleeps[1]?.delayMs).toBe(180);
      sleeps[1]?.resolve();
      await flushMicrotasks();
      expect(notifyCount).toBeGreaterThanOrEqual(1);
      expect(findNodeById(view.root(), 'hc-delay-surface')).not.toBeNull();

      // Pointer leaves trigger (schedules 140ms close), then enters surface before close fires -> cancels close.
      getTriggerHover()?.(false, cx);
      expect(sleeps.length).toBe(3);
      expect(sleeps[2]?.delayMs).toBe(140);
      expect(findNodeById(view.root(), 'hc-delay-surface')).not.toBeNull();

      getSurfaceHover()?.(true, cx);
      expect(sleeps[2]?.canceled).toBe(true);
      sleeps[2]?.resolve();
      await flushMicrotasks();
      expect(findNodeById(view.root(), 'hc-delay-surface')).not.toBeNull();

      // Pointer leaves surface (schedules 140ms close), then re-enters trigger -> cancels close.
      getSurfaceHover()?.(false, cx);
      expect(sleeps.length).toBe(4);
      expect(sleeps[3]?.delayMs).toBe(140);

      getTriggerHover()?.(true, cx);
      expect(sleeps[3]?.canceled).toBe(true);
      sleeps[3]?.resolve();
      await flushMicrotasks();
      expect(findNodeById(view.root(), 'hc-delay-surface')).not.toBeNull();

      // Pointer leaves trigger without re-entering -> 140ms close fires and closes card.
      getTriggerHover()?.(false, cx);
      expect(sleeps.length).toBe(5);
      expect(sleeps[4]?.delayMs).toBe(140);
      sleeps[4]?.resolve();
      await flushMicrotasks();
      expect(findNodeById(view.root(), 'hc-delay-surface')).toBeNull();
      expect(jsTimerCalls).toBe(0);
    } finally {
      (globalThis as Record<string, unknown>).setTimeout = originalSetTimeout;
      view.dispose();
    }
  });

  test('opens on keyboard focus, stays open while focus enters Inspect button, invokes onInspect, and restores trigger focus on Escape', () => {
    let inspectCalls = 0;
    const view = mountKit((ctx) =>
      h_flex()
        .id('hc-kbd-harness')
        .children([
          renderHoverCard(ctx, {
            id: 'hc-kbd',
            triggerLabel: 'Relay Node',
            eyebrow: 'RELAY',
            title: 'Relay Node',
            subtitle: 'Active channel',
            bodyZone: div().id('hc-kbd-body-copy').child('Latency 4.2 ms'),
            inspectLabel: 'Inspect subject',
            onInspect: () => {
              inspectCalls += 1;
            },
          }),
          renderButton(ctx, {
            id: 'hc-after-btn',
            label: 'Next Control',
          }),
        ]),
    );

    try {
      expect(findNodeById(view.root(), 'hc-kbd-surface')).toBeNull();

      // Tab onto trigger opens the hover card.
      view.tab();
      expect(view.focusedId()).toBe('hc-kbd-trigger');
      expect(findNodeById(view.root(), 'hc-kbd-surface')).not.toBeNull();
      expect(findNodeById(view.root(), 'hc-kbd-inspect')).not.toBeNull();

      // Tab into the Inspect button inside the open card keeps the surface mounted.
      view.tab();
      expect(view.focusedId()).toBe('hc-kbd-inspect');
      expect(findNodeById(view.root(), 'hc-kbd-surface')).not.toBeNull();

      // Enter invokes onInspect via keyboard.
      view.pressKey('Enter');
      expect(inspectCalls).toBe(1);

      // Clicking the Inspect button also invokes onInspect.
      view.click('hc-kbd-inspect');
      expect(inspectCalls).toBe(2);

      // Escape inside the open surface closes the card and restores focus to the trigger.
      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'hc-kbd-surface')).toBeNull();
      expect(view.focusedId()).toBe('hc-kbd-trigger');
      const triggerAfterEsc = findNodeById(view.root(), 'hc-kbd-trigger');
      expect(triggerAfterEsc !== null ? attrOfNode(triggerAfterEsc, 'aria-expanded') : null).toBe(
        'false',
      );

      // Tabbing away and back re-opens on trigger focus.
      view.tab();
      expect(view.focusedId()).toBe('hc-after-btn');
      expect(findNodeById(view.root(), 'hc-kbd-surface')).toBeNull();

      view.shiftTab();
      expect(view.focusedId()).toBe('hc-kbd-trigger');
      expect(findNodeById(view.root(), 'hc-kbd-surface')).not.toBeNull();

      // Outside press dismisses the open surface via renderAnchoredPopup's on_mouse_down_out.
      const openSurface = findNodeById(view.root(), 'hc-kbd-surface');
      expect(openSurface).not.toBeNull();
      const outsideHandler =
        openSurface !== null
          ? (readLastCallArg(openSurface, 'on_mouse_down_out') as
              | ((ev: unknown, cx: Context) => void)
              | undefined)
          : undefined;
      expect(typeof outsideHandler).toBe('function');
      outsideHandler?.({}, makeFakeContext() as unknown as Context);
      view.rerender();
      expect(findNodeById(view.root(), 'hc-kbd-surface')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('supports controlled and cancelable onOpenChange, custom actionZone, closeOnInspect, and disabled suppression', () => {
    const controller: HoverCardController = createHoverCardController();
    let controlledOpen = false;
    let cancelNext = true;
    const reasons: PopupChangeReason[] = [];

    const controlledView = mountKit((ctx) =>
      renderHoverCard(ctx, {
        id: 'hc-ctrl',
        open: controlledOpen,
        controller,
        triggerLabel: 'Controlled Node',
        title: 'Controlled Node',
        actionZone: renderButton(ctx, {
          id: 'hc-ctrl-custom-action',
          label: 'Custom Action',
        }),
        onOpenChange: (nextOpen, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          reasons.push(details.reason);
          controlledOpen = nextOpen;
        },
      }),
    );

    try {
      expect(controller.call((api) => api.open('imperative', 'programmatic'))).toBe(false);
      expect(controlledOpen).toBe(false);

      cancelNext = false;
      expect(controller.call((api) => api.open('imperative', 'programmatic'))).toBe(true);
      expect(controlledOpen).toBe(true);
      controlledView.rerender();
      expect(findNodeById(controlledView.root(), 'hc-ctrl-surface')).not.toBeNull();
      expect(findNodeById(controlledView.root(), 'hc-ctrl-custom-action')).not.toBeNull();

      expect(controller.call((api) => api.close('close-press', 'pointer'))).toBe(true);
      expect(controlledOpen).toBe(false);
      controlledView.rerender();
      expect(findNodeById(controlledView.root(), 'hc-ctrl-surface')).toBeNull();
      expect(reasons).toEqual(['imperative', 'close-press']);
    } finally {
      controlledView.dispose();
    }

    let closedInspectCalls = 0;
    const closeOnInspectView = mountKit((ctx) =>
      renderHoverCard(ctx, {
        id: 'hc-close-inspect',
        defaultOpen: true,
        triggerLabel: 'Beacon',
        title: 'Beacon',
        inspectLabel: 'Inspect and close',
        closeOnInspect: true,
        onInspect: () => {
          closedInspectCalls += 1;
        },
      }),
    );

    try {
      expect(findNodeById(closeOnInspectView.root(), 'hc-close-inspect-surface')).not.toBeNull();
      closeOnInspectView.click('hc-close-inspect-inspect');
      expect(closedInspectCalls).toBe(1);
      expect(findNodeById(closeOnInspectView.root(), 'hc-close-inspect-surface')).toBeNull();
    } finally {
      closeOnInspectView.dispose();
    }

    const disabledView = mountKit((ctx) =>
      renderHoverCard(ctx, {
        id: 'hc-disabled',
        disabled: true,
        defaultOpen: true,
        triggerLabel: 'Offline',
        title: 'Offline',
      }),
    );

    try {
      expect(findNodeById(disabledView.root(), 'hc-disabled-surface')).toBeNull();
      const trigger = findNodeById(disabledView.root(), 'hc-disabled-trigger');
      expect(trigger).not.toBeNull();
      if (trigger !== null) {
        expect(tabStopInfoOf(trigger)).toEqual({ tabIndex: null, tabStop: false });
      }
    } finally {
      disabledView.dispose();
    }
  });

  test('renders all catalogue scenes across regular and compact densities with zero duplicate IDs and resolves neutral skin density metrics', () => {
    const tokens = resolveKitTokens();
    const compactSurface = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'hover-card',
      part: 'surface',
      density: 'compact',
    });
    const regularSurface = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'hover-card',
      part: 'surface',
      density: 'regular',
    });
    expect(compactSurface.minWidth).toBe(248);
    expect(compactSurface.maxWidth).toBe(320);
    expect(regularSurface.minWidth).toBe(280);
    expect(regularSurface.maxWidth).toBe(360);

    expect(HOVER_CARD_CATALOGUE_ENTRY.id).toBe('hover-card');
    expect(HOVER_CARD_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(HOVER_CARD_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const density of ['regular', 'compact'] as const) {
      for (const scene of HOVER_CARD_CATALOGUE_ENTRY.scenes) {
        const view = mountKit((ctx) => scene.render(ctx), { density });
        try {
          expect(view.root().childNodes.length).toBeGreaterThan(0);
          expect(findDuplicateIds(view.root())).toEqual([]);
        } finally {
          view.dispose();
        }
      }
    }
  });
});
