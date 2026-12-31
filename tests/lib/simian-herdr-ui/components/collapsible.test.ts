import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { collapsiblePrimitive, createCollapsibleController, renderCollapsible } = await import(
  '../../../../src/lib/simian-herdr-ui/components/collapsible/collapsible.ts'
);
const { COLLAPSIBLE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/collapsible/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const { attrOfNode, findDuplicateIds, findNodeById, findNodesBySlot, readLastCallArg, roleOfNode } =
  await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/collapsible', () => {
  test('passes WAI-ARIA disclosure pattern check in closed, open, and keepMounted configurations', () => {
    const closedView = mountKit((ctx) =>
      renderCollapsible(ctx, {
        id: 'col-closed',
        title: 'Build Output',
        count: 12,
        defaultOpen: false,
        content: 'Detailed compiler output.',
      }),
    );
    checkPattern(closedView, 'disclosure');
    closedView.dispose();

    const openView = mountKit((ctx) =>
      renderCollapsible(ctx, {
        id: 'col-open',
        title: 'Active Connections',
        defaultOpen: true,
        content: 'Three healthy links.',
      }),
    );
    checkPattern(openView, 'disclosure');
    openView.dispose();

    const keptView = mountKit((ctx) =>
      renderCollapsible(ctx, {
        id: 'col-kept',
        title: 'Persistent Log',
        defaultOpen: false,
        keepMounted: true,
        content: 'Retained across collapse.',
      }),
    );
    checkPattern(keptView, 'disclosure');
    keptView.dispose();
  });

  test('toggles via click, Enter, and Space, updates ARIA links, and supports controller', () => {
    const controller = createCollapsibleController();
    const events: Array<{ open: boolean; reason: string; source: string }> = [];

    const view = mountKit((ctx) =>
      renderCollapsible(ctx, {
        id: 'col-toggle',
        title: 'Task Details',
        count: 7,
        defaultOpen: false,
        controller,
        onOpenChange: (open, details) => {
          events.push({ open, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      const triggerBefore = findNodeById(view.root(), 'col-toggle-trigger');
      expect(triggerBefore).not.toBeNull();
      if (triggerBefore === null) return;
      expect(roleOfNode(triggerBefore)).toBe('button');
      expect(attrOfNode(triggerBefore, 'aria-expanded')).toBe('false');
      expect(attrOfNode(triggerBefore, 'aria-controls')).toBeUndefined();
      expect(findNodeById(view.root(), 'col-toggle-panel')).toBeNull();

      view.click('col-toggle-trigger');
      const triggerOpen = findNodeById(view.root(), 'col-toggle-trigger');
      const panelOpen = findNodeById(view.root(), 'col-toggle-panel');
      expect(triggerOpen).not.toBeNull();
      expect(panelOpen).not.toBeNull();
      if (triggerOpen === null || panelOpen === null) return;
      expect(attrOfNode(triggerOpen, 'aria-expanded')).toBe('true');
      expect(attrOfNode(triggerOpen, 'aria-controls')).toBe('col-toggle-panel');
      expect(roleOfNode(panelOpen)).toBe('region');
      expect(attrOfNode(panelOpen, 'aria-labelledby')).toBe('col-toggle-trigger');
      expect(attrOfNode(panelOpen, 'aria-hidden')).toBeUndefined();

      view.focus('col-toggle-trigger');
      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'col-toggle-panel')).toBeNull();
      expect(
        attrOfNode(findNodeById(view.root(), 'col-toggle-trigger') ?? triggerOpen, 'aria-expanded'),
      ).toBe('false');

      view.pressKey('Space');
      expect(findNodeById(view.root(), 'col-toggle-panel')).not.toBeNull();

      expect(controller.call((api) => api.isOpen())).toBe(true);
      controller.call((api) => api.close());
      view.rerender();
      expect(findNodeById(view.root(), 'col-toggle-panel')).toBeNull();

      controller.call((api) => api.open());
      view.rerender();
      expect(findNodeById(view.root(), 'col-toggle-panel')).not.toBeNull();

      expect(events).toEqual([
        { open: true, reason: 'trigger-press', source: 'pointer' },
        { open: false, reason: 'trigger-press', source: 'keyboard' },
        { open: true, reason: 'trigger-press', source: 'keyboard' },
        { open: false, reason: 'imperative', source: 'programmatic' },
        { open: true, reason: 'imperative', source: 'programmatic' },
      ]);
      expect(collapsiblePrimitive.definitionName).toBe('collapsible');
    } finally {
      view.dispose();
    }
  });

  test('keeps body mounted with aria-hidden="true" while closed when keepMounted is true', () => {
    const view = mountKit((ctx) =>
      renderCollapsible(ctx, {
        id: 'col-keep',
        title: 'Mounted Panel',
        defaultOpen: false,
        keepMounted: true,
        content: 'Always in tree.',
      }),
    );

    try {
      const triggerClosed = findNodeById(view.root(), 'col-keep-trigger');
      const panelClosed = findNodeById(view.root(), 'col-keep-panel');
      expect(triggerClosed).not.toBeNull();
      expect(panelClosed).not.toBeNull();
      if (triggerClosed === null || panelClosed === null) return;
      expect(attrOfNode(triggerClosed, 'aria-controls')).toBe('col-keep-panel');
      expect(attrOfNode(panelClosed, 'aria-hidden')).toBe('true');

      view.click('col-keep-trigger');
      const panelOpen = findNodeById(view.root(), 'col-keep-panel');
      expect(panelOpen).not.toBeNull();
      if (panelOpen === null) return;
      expect(attrOfNode(panelOpen, 'aria-hidden')).toBeUndefined();

      view.click('col-keep-trigger');
      const panelReclosed = findNodeById(view.root(), 'col-keep-panel');
      expect(panelReclosed).not.toBeNull();
      if (panelReclosed === null) return;
      expect(attrOfNode(panelReclosed, 'aria-hidden')).toBe('true');
    } finally {
      view.dispose();
    }
  });

  test('enforces disabled guard across pointer, keyboard, and imperative calls', () => {
    const controller = createCollapsibleController();
    let changeCount = 0;

    const view = mountKit((ctx) =>
      renderCollapsible(ctx, {
        id: 'col-disabled',
        title: 'Locked Section',
        defaultOpen: true,
        disabled: true,
        controller,
        content: 'Remains open.',
        onOpenChange: () => {
          changeCount += 1;
        },
      }),
    );

    try {
      const trigger = findNodeById(view.root(), 'col-disabled-trigger');
      expect(trigger).not.toBeNull();
      if (trigger === null) return;
      expect(attrOfNode(trigger, 'aria-disabled')).toBe('true');
      expect(attrOfNode(trigger, 'aria-expanded')).toBe('true');

      view.click('col-disabled-trigger');
      view.focus('col-disabled-trigger');
      view.pressKey('Enter');
      view.pressKey('Space');
      expect(controller.call((api) => api.toggle())).toBe(false);
      view.rerender();

      expect(changeCount).toBe(0);
      expect(findNodeById(view.root(), 'col-disabled-panel')).not.toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('respects controlled open state and cancelable onOpenChange callbacks', () => {
    let controlledOpen = false;
    let blockChanges = true;
    const seenCalls: Array<{ next: boolean; canceled: boolean }> = [];

    const view = mountKit((ctx) =>
      renderCollapsible(ctx, {
        id: 'col-controlled',
        title: 'Controlled Panel',
        open: controlledOpen,
        content: 'Controlled content.',
        onOpenChange: (nextOpen, details) => {
          if (blockChanges) {
            details.cancel();
            seenCalls.push({ next: nextOpen, canceled: details.canceled });
            return;
          }
          controlledOpen = nextOpen;
          seenCalls.push({ next: nextOpen, canceled: details.canceled });
        },
      }),
    );

    try {
      view.click('col-controlled-trigger');
      view.rerender();
      expect(findNodeById(view.root(), 'col-controlled-panel')).toBeNull();
      expect(seenCalls).toEqual([{ next: true, canceled: true }]);

      blockChanges = false;
      view.click('col-controlled-trigger');
      expect(controlledOpen).toBe(true);
      expect(findNodeById(view.root(), 'col-controlled-panel')).toBeNull();
      view.rerender();
      expect(findNodeById(view.root(), 'col-controlled-panel')).not.toBeNull();

      blockChanges = true;
      view.click('col-controlled-trigger');
      view.rerender();
      expect(controlledOpen).toBe(true);
      expect(findNodeById(view.root(), 'col-controlled-panel')).not.toBeNull();
      expect(seenCalls).toEqual([
        { next: true, canceled: true },
        { next: true, canceled: false },
        { next: false, canceled: true },
      ]);
    } finally {
      view.dispose();
    }

    const uncontrolledCanceled = mountKit((ctx) =>
      renderCollapsible(ctx, {
        id: 'col-cancel-uncontrolled',
        title: 'Guarded Uncontrolled',
        defaultOpen: false,
        content: 'Guarded body.',
        onOpenChange: (_nextOpen, details) => {
          details.cancel();
        },
      }),
    );
    try {
      uncontrolledCanceled.click('col-cancel-uncontrolled-trigger');
      expect(findNodeById(uncontrolledCanceled.root(), 'col-cancel-uncontrolled-panel')).toBeNull();
    } finally {
      uncontrolledCanceled.dispose();
    }
  });

  test('renders optional count and pending spinner slots and applies neutral skin density metrics', () => {
    const tokens = resolveKitTokens();
    const compactTrigger = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'collapsible',
      part: 'trigger',
      density: 'compact',
      states: ['open', 'focused'],
    });
    expect(compactTrigger.minHeight).toBe(tokens.density.compact.hitH);
    expect(compactTrigger.edgeRules?.bottom?.width).toBe(tokens.stroke.hairline);
    expect(compactTrigger.focusRing?.frameColor).toBe(tokens.colors.focusRing);

    const regularBody = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'collapsible',
      part: 'body',
      density: 'regular',
      states: ['open'],
    });
    expect(regularBody.padding).toEqual({
      x: tokens.density.regular.rowInsetX,
      y: tokens.space.s12,
    });

    const compactBody = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'collapsible',
      part: 'body',
      density: 'compact',
      states: ['open'],
    });
    expect(compactBody.padding).toEqual({
      x: tokens.density.compact.rowInsetX,
      y: tokens.space.s10,
    });

    const view = mountKit((ctx) =>
      renderCollapsible(ctx, {
        id: 'col-meta',
        title: 'Long Metadata Heading',
        count: 42,
        pending: true,
        defaultOpen: true,
        content: 'Body text.',
      }),
    );

    try {
      expect(findNodesBySlot(view.root(), 'collapsible-count').length).toBe(1);
      expect(findNodesBySlot(view.root(), 'collapsible-spinner').length).toBe(1);
      const titleNode = findNodeById(view.root(), 'col-meta-title');
      expect(titleNode).not.toBeNull();
      if (titleNode !== null) {
        expect(readLastCallArg(titleNode, 'truncate')).toBeUndefined();
        expect(titleNode.calls.some((call) => call.method === 'truncate')).toBe(true);
      }
    } finally {
      view.dispose();
    }
  });

  test('renders every scene in COLLAPSIBLE_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of COLLAPSIBLE_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
