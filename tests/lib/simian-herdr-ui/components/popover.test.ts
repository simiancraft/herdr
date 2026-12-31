import { describe, expect, test } from 'bun:test';
import type { PopupChangeReason } from '../../../../src/lib/simian-herdr-ui/behaviors/popup.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { createPopoverController, popoverPrimitive, renderPopover } = await import(
  '../../../../src/lib/simian-herdr-ui/components/popover/popover.ts'
);
const { POPOVER_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/popover/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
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

describe('components/popover', () => {
  test('renders closed at rest and toggles open and closed via pointer press and Enter or Space while keeping trigger visible', () => {
    const events: Array<{ open: boolean; reason: PopupChangeReason; source: string }> = [];
    const view = mountKit((ctx) =>
      renderPopover(ctx, {
        id: 'pop-basic',
        anchor: 'bottom_right',
        triggerGlyph: '◈',
        triggerLabel: 'Details',
        title: 'Worker summary',
        description: 'Current status and recent throughput.',
        contentZone: div().id('pop-basic-custom-body').child('Latency 12 ms'),
        footerZone: div().id('pop-basic-custom-footer').child('Synced'),
        onOpenChange: (open, details) => {
          events.push({ open, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      expect(popoverPrimitive.definitionName).toBe('popover');
      expect(attrOfNode(view.root(), 'data-state')).toBe('closed');

      const triggerClosed = findNodeById(view.root(), 'pop-basic-trigger');
      expect(triggerClosed).not.toBeNull();
      if (triggerClosed === null) return;
      expect(roleOfNode(triggerClosed)).toBe('button');
      expect(gpuiRoleOfNode(triggerClosed)).toBe('button');
      expect(attrOfNode(triggerClosed, 'aria-haspopup')).toBe('dialog');
      expect(attrOfNode(triggerClosed, 'aria-expanded')).toBe('false');
      expect(attrOfNode(triggerClosed, 'aria-controls')).toBeUndefined();
      expect(tabStopInfoOf(triggerClosed)).toEqual({ tabIndex: 0, tabStop: true });
      expect(collectNodeText(triggerClosed)).toEqual(['◈', 'Details']);
      expect(findNodeById(view.root(), 'pop-basic-surface')).toBeNull();

      view.click('pop-basic-trigger');

      const popupNode = findNodeById(view.root(), 'pop-basic-popup');
      const triggerOpen = findNodeById(view.root(), 'pop-basic-trigger');
      const surface = findNodeById(view.root(), 'pop-basic-surface');
      const title = findNodeById(view.root(), 'pop-basic-title');
      const description = findNodeById(view.root(), 'pop-basic-description');
      const closeBtn = findNodeById(view.root(), 'pop-basic-close');

      expect(popupNode).not.toBeNull();
      expect(triggerOpen).not.toBeNull();
      expect(surface).not.toBeNull();
      expect(title).not.toBeNull();
      expect(description).not.toBeNull();
      expect(closeBtn).not.toBeNull();
      if (
        popupNode === null ||
        triggerOpen === null ||
        surface === null ||
        title === null ||
        description === null ||
        closeBtn === null
      ) {
        return;
      }

      expect(readLastCallArg(popupNode, 'anchor')).toBe('bottom_right');
      expect(attrOfNode(triggerOpen, 'aria-expanded')).toBe('true');
      expect(attrOfNode(triggerOpen, 'aria-controls')).toBe('pop-basic-surface');
      expect(roleOfNode(surface)).toBe('dialog');
      expect(gpuiRoleOfNode(surface)).toBe('dialog');
      expect(attrOfNode(surface, 'aria-modal')).toBe('false');
      expect(attrOfNode(surface, 'aria-labelledby')).toBe('pop-basic-title');
      expect(attrOfNode(surface, 'aria-describedby')).toBe('pop-basic-description');
      expect(roleOfNode(title)).toBe('heading');
      expect(attrOfNode(title, 'aria-level')).toBe('3');
      expect(collectNodeText(title)).toEqual(['Worker summary']);
      expect(collectNodeText(description)).toEqual(['Current status and recent throughput.']);
      expect(findNodeById(view.root(), 'pop-basic-custom-body')).not.toBeNull();
      expect(findNodeById(view.root(), 'pop-basic-custom-footer')).not.toBeNull();
      expect(roleOfNode(closeBtn)).toBe('button');
      expect(attrOfNode(closeBtn, 'aria-label')).toBe('Close popover');
      expect(collectNodeText(closeBtn)).toEqual(['×']);

      view.click('pop-basic-trigger');
      expect(findNodeById(view.root(), 'pop-basic-surface')).toBeNull();

      view.focus('pop-basic-trigger');
      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'pop-basic-surface')).not.toBeNull();

      view.pressKey('Space');
      expect(findNodeById(view.root(), 'pop-basic-surface')).toBeNull();

      expect(events).toEqual([
        { open: true, reason: 'trigger-press', source: 'pointer' },
        { open: false, reason: 'trigger-press', source: 'pointer' },
        { open: true, reason: 'trigger-key', source: 'keyboard' },
        { open: false, reason: 'trigger-key', source: 'keyboard' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('supports custom triggerZone and falls back to aria-label when title is omitted', () => {
    const view = mountKit((ctx) =>
      renderPopover(ctx, {
        id: 'pop-custom-trigger',
        ariaLabel: 'Quick telemetry panel',
        triggerAriaLabel: 'Inspect quick telemetry',
        triggerZone: div().id('pop-custom-chip').child('Live chip'),
        content: 'All workers healthy.',
      }),
    );

    try {
      expect(findNodeById(view.root(), 'pop-custom-chip')).not.toBeNull();
      const trigger = findNodeById(view.root(), 'pop-custom-trigger-trigger');
      expect(trigger).not.toBeNull();
      if (trigger !== null) {
        expect(attrOfNode(trigger, 'aria-label')).toBe('Inspect quick telemetry');
      }

      view.click('pop-custom-chip');
      const surface = findNodeById(view.root(), 'pop-custom-trigger-surface');
      expect(surface).not.toBeNull();
      if (surface !== null) {
        expect(attrOfNode(surface, 'aria-label')).toBe('Quick telemetry panel');
        expect(attrOfNode(surface, 'aria-labelledby')).toBeUndefined();
        expect(attrOfNode(surface, 'aria-describedby')).toBeUndefined();
      }
      expect(findNodeById(view.root(), 'pop-custom-chip')).not.toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('restores keyboard focus to trigger on Escape dismissal and close button dismissal', () => {
    const events: PopupChangeReason[] = [];
    const returnedTo: string[] = [];
    const view = mountKit((ctx) =>
      renderPopover(ctx, {
        id: 'pop-focus',
        triggerLabel: 'Inspect',
        title: 'Focus return check',
        content: 'Press Escape or activate the close button.',
        onOpenChange: (_open, details) => {
          events.push(details.reason);
        },
        onReturnFocus: (targetId) => {
          returnedTo.push(targetId);
        },
      }),
    );

    try {
      const triggerAddress = formatPartAddress('pop-focus', 'trigger', '');

      view.tab();
      expect(view.focusedId()).toBe('pop-focus-trigger');
      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'pop-focus-surface')).not.toBeNull();

      view.tab();
      expect(view.focusedId()).toBe('pop-focus-close');
      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'pop-focus-surface')).toBeNull();
      expect(view.focusedId()).toBe('pop-focus-trigger');
      expect(view.host.focusedPartAddress()).toBe(triggerAddress);

      view.pressKey('Space');
      expect(findNodeById(view.root(), 'pop-focus-surface')).not.toBeNull();

      view.click('pop-focus-close');
      expect(findNodeById(view.root(), 'pop-focus-surface')).toBeNull();
      expect(view.focusedId()).toBe('pop-focus-trigger');
      expect(view.host.focusedPartAddress()).toBe(triggerAddress);

      view.click('pop-focus-trigger');
      expect(findNodeById(view.root(), 'pop-focus-surface')).not.toBeNull();
      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'pop-focus-surface')).toBeNull();
      expect(view.focusedId()).toBe('pop-focus-trigger');

      expect(events).toEqual([
        'trigger-key',
        'escape-key',
        'trigger-key',
        'close-press',
        'trigger-press',
        'escape-key',
      ]);
      expect(returnedTo).toEqual([triggerAddress, triggerAddress, triggerAddress]);
    } finally {
      view.dispose();
    }
  });

  test('handles outside-press dismissal, non-dismissible outside-press guard, dismissOnEscape false, and disabled trigger', () => {
    const reasons: PopupChangeReason[] = [];
    const returnedTo: string[] = [];
    const openView = mountKit((ctx) =>
      renderPopover(ctx, {
        id: 'pop-outside',
        defaultOpen: true,
        triggerLabel: 'Outside test',
        title: 'Dismissible panel',
        onOpenChange: (_open, details) => reasons.push(details.reason),
        onReturnFocus: (targetId) => returnedTo.push(targetId),
      }),
    );

    try {
      openView.focus('pop-outside-close');
      expect(openView.focusedId()).toBe('pop-outside-close');
      const surface = findNodeById(openView.root(), 'pop-outside-surface');
      expect(surface).not.toBeNull();
      const outHandler =
        surface !== null ? readLastCallArg(surface, 'on_mouse_down_out') : undefined;
      expect(typeof outHandler).toBe('function');

      let notified = 0;
      (outHandler as (ev: unknown, cx: unknown) => void)(
        {},
        {
          ...makeFakeContext(),
          notify: () => {
            notified += 1;
          },
        },
      );
      expect(notified).toBe(1);
      openView.rerender();

      expect(findNodeById(openView.root(), 'pop-outside-surface')).toBeNull();
      expect(reasons).toEqual(['outside-press']);
      expect(returnedTo).toEqual([]);
    } finally {
      openView.dispose();
    }

    const guardedController = createPopoverController();
    const guardedView = mountKit((ctx) =>
      renderPopover(ctx, {
        id: 'pop-guarded',
        defaultOpen: true,
        dismissOnOutsidePress: false,
        dismissOnEscape: false,
        controller: guardedController,
        triggerLabel: 'Guarded',
        title: 'Persistent panel',
      }),
    );

    try {
      const surface = findNodeById(guardedView.root(), 'pop-guarded-surface');
      expect(surface).not.toBeNull();
      if (surface !== null) {
        expect(readLastCallArg(surface, 'on_mouse_down_out')).toBeUndefined();
      }
      expect(guardedController.call((api) => api.handleOutsidePress())).toBe(false);
      guardedView.focus('pop-guarded-close');
      guardedView.pressKey('Escape');
      expect(findNodeById(guardedView.root(), 'pop-guarded-surface')).not.toBeNull();
    } finally {
      guardedView.dispose();
    }

    const disabledController = createPopoverController();
    const disabledView = mountKit((ctx) =>
      renderPopover(ctx, {
        id: 'pop-disabled',
        disabled: true,
        controller: disabledController,
        triggerLabel: 'Disabled trigger',
        title: 'Blocked',
      }),
    );

    try {
      const trigger = findNodeById(disabledView.root(), 'pop-disabled-trigger');
      expect(trigger).not.toBeNull();
      if (trigger !== null) {
        expect(tabStopInfoOf(trigger)).toEqual({ tabIndex: null, tabStop: false });
      }
      disabledView.click('pop-disabled-trigger');
      expect(disabledController.call((api) => api.open())).toBe(false);
      expect(findNodeById(disabledView.root(), 'pop-disabled-surface')).toBeNull();
    } finally {
      disabledView.dispose();
    }
  });

  test('supports controlled open, cancelable onOpenChange, and external controller', () => {
    const controller = createPopoverController();
    let openState = false;
    let cancelNext = true;
    const seenReasons: PopupChangeReason[] = [];

    const view = mountKit((ctx) =>
      renderPopover(ctx, {
        id: 'pop-ctrl',
        open: openState,
        controller,
        triggerLabel: 'Controlled',
        title: 'Controlled popover',
        onOpenChange: (nextOpen, details) => {
          seenReasons.push(details.reason);
          if (cancelNext) {
            details.cancel();
            return;
          }
          openState = nextOpen;
        },
      }),
    );

    try {
      expect(controller.call((api) => api.open())).toBe(false);
      expect(openState).toBe(false);
      expect(findNodeById(view.root(), 'pop-ctrl-surface')).toBeNull();

      cancelNext = false;
      view.click('pop-ctrl-trigger');
      expect(openState).toBe(true);
      expect(findNodeById(view.root(), 'pop-ctrl-surface')).not.toBeNull();

      cancelNext = true;
      view.click('pop-ctrl-close');
      expect(openState).toBe(true);
      expect(findNodeById(view.root(), 'pop-ctrl-surface')).not.toBeNull();

      cancelNext = false;
      expect(controller.call((api) => api.close('imperative'))).toBe(true);
      expect(openState).toBe(false);
      view.rerender();
      expect(findNodeById(view.root(), 'pop-ctrl-surface')).toBeNull();
      expect(seenReasons).toEqual(['imperative', 'trigger-press', 'close-press', 'imperative']);
    } finally {
      view.dispose();
    }
  });

  test('applies neutral skin tokens and renders all POPOVER_CATALOGUE_ENTRY scenes cleanly across regular and compact densities', () => {
    const tokens = resolveKitTokens();

    const compactSurface = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'popover',
      part: 'surface',
      density: 'compact',
      variant: 'bottom_left',
    });
    expect(compactSurface.bg).toBe(tokens.colors.popover);
    expect(compactSurface.borderWidth).toBe(tokens.stroke.hairline);
    expect(compactSurface.borderColor).toBe(tokens.colors.edge);
    expect(compactSurface.padding).toBe(8);
    expect(compactSurface.maxWidth).toBe(260);

    const regularSurface = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'popover',
      part: 'surface',
      density: 'regular',
      variant: 'top_center',
    });
    expect(regularSurface.padding).toBe(10);
    expect(regularSurface.maxWidth).toBe(300);

    const focusedTrigger = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'popover',
      part: 'trigger',
      states: ['focused'],
    });
    expect(focusedTrigger.focusRing?.frameColor).toBe(tokens.colors.focusRing);
    expect(focusedTrigger.focusRing?.inset).toBe(tokens.space.s0);

    const focusedClose = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'popover',
      part: 'close',
      states: ['focused'],
    });
    expect(focusedClose.focusRing?.frameColor).toBe(tokens.colors.focusRing);
    expect(focusedClose.focusRing?.inset).toBe(tokens.space.s0);

    expect(POPOVER_CATALOGUE_ENTRY.id).toBe('popover');
    expect(POPOVER_CATALOGUE_ENTRY.title).toBe('Popover');
    expect(POPOVER_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(POPOVER_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const density of ['regular', 'compact'] as const) {
      for (const scene of POPOVER_CATALOGUE_ENTRY.scenes) {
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

  test('omits floating surface while anchorVisible is false and restores it when scrolled into view', () => {
    let anchorVisible = false;
    const controller = createPopoverController();
    const view = mountKit((ctx) =>
      renderPopover(
        { ...ctx, anchorVisible },
        {
          id: 'pop-scroll',
          defaultOpen: true,
          controller,
          triggerLabel: 'Node telemetry',
          title: 'Cluster node 04',
          content: 'Live worker telemetry',
        },
      ),
    );

    try {
      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(findNodeById(view.root(), 'pop-scroll-trigger')).not.toBeNull();
      expect(findNodeById(view.root(), 'pop-scroll-surface')).toBeNull();

      anchorVisible = true;
      view.rerender();
      expect(findNodeById(view.root(), 'pop-scroll-surface')).not.toBeNull();

      anchorVisible = false;
      view.rerender();
      expect(controller.call((api) => api.isOpen())).toBe(true);
      expect(findNodeById(view.root(), 'pop-scroll-surface')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('a controlled popover that its owner removes while open works again when it is shown again', () => {
    let closes = 0;
    const options = () => ({
      id: 'pop-reopen',
      open: true,
      title: 'Details',
      onOpenChange: (next: boolean) => {
        if (!next) closes += 1;
      },
    });
    const pop = popoverPrimitive.create(options());
    expect(pop.api.close('close-press', 'pointer')).toBe(true);
    expect(closes).toBe(1);
    pop.setOptions(options());
    expect(pop.api.isOpen()).toBe(true);
    expect(pop.api.close('close-press', 'pointer')).toBe(true);
    expect(closes).toBe(2);
  });
});
