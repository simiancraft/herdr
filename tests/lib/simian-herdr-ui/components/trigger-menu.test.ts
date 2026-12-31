import { describe, expect, test } from 'bun:test';
import type { PopupChangeReason } from '../../../../src/lib/simian-herdr-ui/behaviors/popup.ts';
import type { MenuItem } from '../../../../src/lib/simian-herdr-ui/components/menu/menu.ts';
import type { TriggerMenuOptions } from '../../../../src/lib/simian-herdr-ui/components/trigger-menu/trigger-menu.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { createTriggerMenuController, renderTriggerMenu, triggerMenuPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/trigger-menu/trigger-menu.ts'
);
const { TRIGGER_MENU_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/trigger-menu/scene.ts'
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

const ACTION_ITEMS: readonly MenuItem[] = [
  { id: 'grp-workspace', kind: 'label', label: 'Workspace' },
  { id: 'locked', label: 'Locked action', disabled: true },
  { id: 'reload', label: 'Reload view', glyph: '↻', shortcutKeys: ['Ctrl', 'R'] },
  { id: 'duplicate', label: 'Duplicate pane', glyph: '⧉', shortcutKeys: ['Shift', 'D'] },
  { id: 'sep-danger', kind: 'separator' },
  { id: 'reset', label: 'Reset layout', glyph: '✕', tone: 'danger' },
];

describe('components/trigger-menu', () => {
  test('opens via trigger click, wires menu ARIA attributes only when open, flips indicator chevron, and passes checkPattern(driver, menu)', () => {
    const events: Array<{ open: boolean; reason: PopupChangeReason; source: string }> = [];
    const options: TriggerMenuOptions = {
      id: 'tm-basic',
      anchor: 'bottom_right',
      triggerGlyph: '⌘',
      triggerLabel: 'Actions',
      items: ACTION_ITEMS,
      onOpenChange: (open, details) => {
        events.push({ open, reason: details.reason, source: details.source });
      },
    };
    const view = mountKit((ctx) => renderTriggerMenu(ctx, options));

    try {
      expect(triggerMenuPrimitive.definitionName).toBe('trigger-menu');
      expect(attrOfNode(view.root(), 'data-state')).toBe('closed');

      const triggerClosed = findNodeById(view.root(), 'tm-basic-trigger');
      expect(triggerClosed).not.toBeNull();
      if (triggerClosed === null) return;
      expect(roleOfNode(triggerClosed)).toBe('button');
      expect(gpuiRoleOfNode(triggerClosed)).toBe('button');
      expect(attrOfNode(triggerClosed, 'aria-haspopup')).toBe('menu');
      expect(attrOfNode(triggerClosed, 'aria-expanded')).toBe('false');
      expect(attrOfNode(triggerClosed, 'aria-controls')).toBeUndefined();
      expect(tabStopInfoOf(triggerClosed)).toEqual({ tabIndex: 0, tabStop: true });
      expect(collectNodeText(triggerClosed)).toEqual(['⌘', 'Actions', '▾']);
      expect(findNodeById(view.root(), 'tm-basic-surface')).toBeNull();
      expect(findNodeById(view.root(), 'tm-basic-menu')).toBeNull();

      view.click('tm-basic-trigger');

      const popupNode = findNodeById(view.root(), 'tm-basic-popup');
      const triggerOpen = findNodeById(view.root(), 'tm-basic-trigger');
      const surface = findNodeById(view.root(), 'tm-basic-surface');
      const menu = findNodeById(view.root(), 'tm-basic-menu');

      expect(popupNode).not.toBeNull();
      expect(triggerOpen).not.toBeNull();
      expect(surface).not.toBeNull();
      expect(menu).not.toBeNull();
      if (popupNode === null || triggerOpen === null || surface === null || menu === null) return;

      expect(readLastCallArg(popupNode, 'anchor')).toBe('bottom_right');
      expect(attrOfNode(triggerOpen, 'aria-expanded')).toBe('true');
      expect(attrOfNode(triggerOpen, 'aria-controls')).toBe('tm-basic-menu');
      expect(attrOfNode(triggerOpen, 'data-state')).toBe('open');
      expect(collectNodeText(triggerOpen)).toEqual(['⌘', 'Actions', '▴']);
      expect(roleOfNode(menu)).toBe('menu');
      expect(attrOfNode(menu, 'aria-labelledby')).toBe('tm-basic-trigger');
      expect(() => checkPattern(view, 'menu')).not.toThrow();

      view.click('tm-basic-trigger');
      expect(findNodeById(view.root(), 'tm-basic-surface')).toBeNull();
      expect(findNodeById(view.root(), 'tm-basic-menu')).toBeNull();
      expect(events).toEqual([
        { open: true, reason: 'trigger-press', source: 'pointer' },
        { open: false, reason: 'trigger-press', source: 'pointer' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('opens on ArrowDown, ArrowUp, Enter, and Space while focusing first or last enabled menu item', () => {
    const view = mountKit((ctx) =>
      renderTriggerMenu(ctx, {
        id: 'tm-kb',
        triggerLabel: 'Commands',
        items: ACTION_ITEMS,
      }),
    );

    try {
      const triggerAddress = formatPartAddress('tm-kb', 'trigger', '');

      // ArrowDown opens and focuses the first enabled menu item (skipping label and disabled row).
      view.focus('tm-kb-trigger');
      view.pressKey('ArrowDown');
      expect(findNodeById(view.root(), 'tm-kb-menu')).not.toBeNull();
      expect(view.focusedId()).toBe('tm-kb-menu-item-reload');
      expect(() => checkPattern(view, 'menu')).not.toThrow();

      // Escape returns focus to the invoking trigger.
      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'tm-kb-menu')).toBeNull();
      expect(view.focusedId()).toBe('tm-kb-trigger');
      expect(view.host.focusedPartAddress()).toBe(triggerAddress);

      // ArrowUp opens and focuses the last enabled menu item.
      view.pressKey('ArrowUp');
      expect(findNodeById(view.root(), 'tm-kb-menu')).not.toBeNull();
      expect(view.focusedId()).toBe('tm-kb-menu-item-reset');

      view.pressKey('Escape');
      expect(view.focusedId()).toBe('tm-kb-trigger');

      // Enter opens and focuses the first enabled menu item.
      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'tm-kb-menu')).not.toBeNull();
      expect(view.focusedId()).toBe('tm-kb-menu-item-reload');

      view.pressKey('Escape');
      expect(view.focusedId()).toBe('tm-kb-trigger');

      // Space opens and focuses the first enabled menu item.
      view.pressKey('Space');
      expect(findNodeById(view.root(), 'tm-kb-menu')).not.toBeNull();
      expect(view.focusedId()).toBe('tm-kb-menu-item-reload');
    } finally {
      view.dispose();
    }
  });

  test('activates action items, closes with item-select, and restores focus to the invoking trigger', () => {
    const actions: string[] = [];
    const reasons: PopupChangeReason[] = [];
    const returnedTo: string[] = [];

    const view = mountKit((ctx) =>
      renderTriggerMenu(ctx, {
        id: 'tm-select',
        triggerLabel: 'Run',
        items: ACTION_ITEMS,
        onAction: (itemId) => actions.push(itemId),
        onOpenChange: (_open, details) => reasons.push(details.reason),
        onReturnFocus: (target) => returnedTo.push(target),
      }),
    );

    try {
      const triggerAddress = formatPartAddress('tm-select', 'trigger', '');

      // Keyboard open -> ArrowDown -> Enter activates item, closes menu, and restores trigger focus.
      view.focus('tm-select-trigger');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('tm-select-menu-item-reload');

      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('tm-select-menu-item-duplicate');

      view.pressKey('Enter');
      expect(actions).toEqual(['duplicate']);
      expect(findNodeById(view.root(), 'tm-select-menu')).toBeNull();
      expect(view.focusedId()).toBe('tm-select-trigger');
      expect(view.host.focusedPartAddress()).toBe(triggerAddress);

      // Pointer open -> click action item closes menu and restores trigger focus.
      view.click('tm-select-trigger');
      expect(findNodeById(view.root(), 'tm-select-menu')).not.toBeNull();
      view.click('tm-select-menu-item-reload');
      expect(actions).toEqual(['duplicate', 'reload']);
      expect(findNodeById(view.root(), 'tm-select-menu')).toBeNull();
      expect(view.focusedId()).toBe('tm-select-trigger');

      // Disabled item never triggers action or closes menu.
      view.click('tm-select-trigger');
      view.click('tm-select-menu-item-locked');
      expect(actions).toEqual(['duplicate', 'reload']);
      expect(findNodeById(view.root(), 'tm-select-menu')).not.toBeNull();

      expect(reasons).toEqual([
        'trigger-key',
        'item-select',
        'trigger-press',
        'item-select',
        'trigger-press',
      ]);
      expect(returnedTo).toEqual([triggerAddress, triggerAddress]);
    } finally {
      view.dispose();
    }
  });

  test('supports closeOnCheck false for checkable and radio view options while still closing on action items', () => {
    const checkedLog: Array<{ id: string; checked: boolean }> = [];
    const actions: string[] = [];

    const view = mountKit((ctx) =>
      renderTriggerMenu(ctx, {
        id: 'tm-view',
        defaultOpen: true,
        closeOnCheck: false,
        triggerLabel: 'View options',
        onCheckedChange: (id, checked) => checkedLog.push({ id, checked }),
        onAction: (id) => actions.push(id),
        items: [
          { id: 'wrap', kind: 'checkbox', label: 'Word wrap', checked: true },
          { id: 'sort-name', kind: 'radio', groupKey: 'sort', label: 'Name', checked: true },
          { id: 'sort-date', kind: 'radio', groupKey: 'sort', label: 'Date', checked: false },
          { id: 'sep', kind: 'separator' },
          { id: 'reset', label: 'Reset defaults' },
        ],
      }),
    );

    try {
      expect(() => checkPattern(view, 'menu')).not.toThrow();

      // Checkbox toggle keeps the menu open when closeOnCheck is false.
      view.click('tm-view-menu-checkboxItem-wrap');
      expect(findNodeById(view.root(), 'tm-view-menu')).not.toBeNull();
      const wrapNode = findNodeById(view.root(), 'tm-view-menu-checkboxItem-wrap');
      expect(wrapNode !== null && attrOfNode(wrapNode, 'aria-checked')).toBe('false');

      // Radio selection also keeps the menu open when closeOnCheck is false.
      view.click('tm-view-menu-radioItem-sort-date');
      expect(findNodeById(view.root(), 'tm-view-menu')).not.toBeNull();
      const sortDate = findNodeById(view.root(), 'tm-view-menu-radioItem-sort-date');
      expect(sortDate !== null && attrOfNode(sortDate, 'aria-checked')).toBe('true');

      // Action item still closes the menu and restores trigger focus.
      view.click('tm-view-menu-item-reset');
      expect(actions).toEqual(['reset']);
      expect(checkedLog).toEqual([
        { id: 'wrap', checked: false },
        { id: 'sort-date', checked: true },
      ]);
      expect(findNodeById(view.root(), 'tm-view-menu')).toBeNull();
      expect(view.focusedId()).toBe('tm-view-trigger');
    } finally {
      view.dispose();
    }

    const persistentActions: string[] = [];
    const persistentView = mountKit((ctx) =>
      renderTriggerMenu(ctx, {
        id: 'tm-stay-open',
        defaultOpen: true,
        closeOnSelect: false,
        triggerLabel: 'Batch actions',
        items: ACTION_ITEMS,
        onAction: (id) => persistentActions.push(id),
      }),
    );
    try {
      persistentView.click('tm-stay-open-menu-item-reload');
      expect(persistentActions).toEqual(['reload']);
      expect(findNodeById(persistentView.root(), 'tm-stay-open-menu')).not.toBeNull();
    } finally {
      persistentView.dispose();
    }
  });

  test('handles Escape dismissal, outside-press dismissal, dismiss guards, and disabled trigger guard', () => {
    const reasons: PopupChangeReason[] = [];
    const returnedTo: string[] = [];

    const outsideView = mountKit((ctx) =>
      renderTriggerMenu(ctx, {
        id: 'tm-outside',
        defaultOpen: true,
        triggerLabel: 'Outside test',
        items: ACTION_ITEMS,
        onOpenChange: (_open, details) => reasons.push(details.reason),
        onReturnFocus: (target) => returnedTo.push(target),
      }),
    );

    try {
      const surface = findNodeById(outsideView.root(), 'tm-outside-surface');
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
      outsideView.rerender();

      expect(findNodeById(outsideView.root(), 'tm-outside-menu')).toBeNull();
      expect(reasons).toEqual(['outside-press']);
      expect(returnedTo).toEqual([]);
    } finally {
      outsideView.dispose();
    }

    const guardedController = createTriggerMenuController();
    const guardedView = mountKit((ctx) =>
      renderTriggerMenu(ctx, {
        id: 'tm-guarded',
        defaultOpen: true,
        dismissOnEscape: false,
        dismissOnOutsidePress: false,
        controller: guardedController,
        triggerLabel: 'Guarded',
        items: ACTION_ITEMS,
      }),
    );

    try {
      const surface = findNodeById(guardedView.root(), 'tm-guarded-surface');
      expect(surface).not.toBeNull();
      if (surface !== null) {
        expect(readLastCallArg(surface, 'on_mouse_down_out')).toBeUndefined();
      }
      expect(guardedController.call((api) => api.handleOutsidePress())).toBe(false);
      guardedView.focus('tm-guarded-menu-item-reload');
      guardedView.pressKey('Escape');
      expect(findNodeById(guardedView.root(), 'tm-guarded-menu')).not.toBeNull();
    } finally {
      guardedView.dispose();
    }

    const disabledController = createTriggerMenuController();
    const disabledView = mountKit((ctx) =>
      renderTriggerMenu(ctx, {
        id: 'tm-disabled',
        disabled: true,
        defaultOpen: true,
        controller: disabledController,
        triggerLabel: 'Unavailable',
        items: ACTION_ITEMS,
      }),
    );

    try {
      const trigger = findNodeById(disabledView.root(), 'tm-disabled-trigger');
      expect(trigger).not.toBeNull();
      if (trigger !== null) {
        expect(tabStopInfoOf(trigger)).toEqual({ tabIndex: null, tabStop: false });
        expect(attrOfNode(trigger, 'aria-expanded')).toBe('false');
        expect(attrOfNode(trigger, 'aria-controls')).toBeUndefined();
      }
      expect(findNodeById(disabledView.root(), 'tm-disabled-menu')).toBeNull();
      disabledView.click('tm-disabled-trigger');
      expect(disabledController.call((api) => api.open())).toBe(false);
      expect(findNodeById(disabledView.root(), 'tm-disabled-menu')).toBeNull();
    } finally {
      disabledView.dispose();
    }
  });

  test('supports custom triggerZone, controlled open, cancelable onOpenChange, and external controller', () => {
    const controller = createTriggerMenuController();
    let openState = false;
    let cancelNext = true;
    const seenReasons: PopupChangeReason[] = [];

    const view = mountKit((ctx) =>
      renderTriggerMenu(ctx, {
        id: 'tm-ctrl',
        open: openState,
        controller,
        triggerAriaLabel: 'Custom trigger actions',
        menuAriaLabel: 'Custom menu actions',
        triggerZone: div().id('tm-custom-pill').child('More'),
        items: ACTION_ITEMS,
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
      expect(findNodeById(view.root(), 'tm-custom-pill')).not.toBeNull();
      expect(controller.call((api) => api.open())).toBe(false);
      expect(openState).toBe(false);

      cancelNext = false;
      view.click('tm-custom-pill');
      expect(openState).toBe(true);
      const menu = findNodeById(view.root(), 'tm-ctrl-menu');
      expect(menu).not.toBeNull();
      if (menu !== null) {
        expect(attrOfNode(menu, 'aria-label')).toBe('Custom menu actions');
      }

      cancelNext = true;
      view.focus('tm-ctrl-menu-item-reload');
      view.pressKey('Escape');
      expect(openState).toBe(true);

      cancelNext = false;
      expect(controller.call((api) => api.close('imperative'))).toBe(true);
      expect(openState).toBe(false);
      view.rerender();
      expect(findNodeById(view.root(), 'tm-ctrl-menu')).toBeNull();
      expect(seenReasons).toEqual(['imperative', 'trigger-press', 'escape-key', 'imperative']);
    } finally {
      view.dispose();
    }
  });

  test('applies neutral skin tokens and renders all TRIGGER_MENU_CATALOGUE_ENTRY scenes cleanly across regular and compact densities', () => {
    const tokens = resolveKitTokens();

    const openTrigger = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'trigger-menu',
      part: 'trigger',
      states: ['open'],
    });
    expect(openTrigger.bg).toBe(tokens.colors.selected);
    expect(openTrigger.borderColor).toBe(tokens.colors.accent);
    expect(openTrigger.edgeRules?.bottom).toEqual({
      width: tokens.stroke.strong,
      color: tokens.colors.accent,
    });

    const focusedTrigger = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'trigger-menu',
      part: 'trigger',
      states: ['focused'],
    });
    expect(focusedTrigger.focusRing?.frameColor).toBe(tokens.colors.focusRing);
    expect(focusedTrigger.focusRing?.inset).toBe(tokens.space.s0);

    const openFocusedTrigger = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'trigger-menu',
      part: 'trigger',
      states: ['open', 'focused'],
    });
    expect(openFocusedTrigger.focusRing?.inset).toBe(tokens.stroke.strong);

    const openIndicator = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'trigger-menu',
      part: 'indicator',
      states: ['open'],
    });
    expect(openIndicator.textColor).toBe(tokens.colors.accent);

    const bottomSurface = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'trigger-menu',
      part: 'surface',
      variant: 'bottom_left',
    });
    expect(bottomSurface.margin).toEqual({ top: tokens.space.s4 });

    expect(TRIGGER_MENU_CATALOGUE_ENTRY.id).toBe('trigger-menu');
    expect(TRIGGER_MENU_CATALOGUE_ENTRY.title).toBe('Trigger Menu');
    expect(TRIGGER_MENU_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(TRIGGER_MENU_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const density of ['regular', 'compact'] as const) {
      for (const scene of TRIGGER_MENU_CATALOGUE_ENTRY.scenes) {
        const view = mountKit((ctx) => scene.render(ctx), { density });
        try {
          expect(view.root().childNodes.length).toBeGreaterThan(0);
          expect(findDuplicateIds(view.root())).toEqual([]);
          if (scene.id === 'trigger-menu-view-options-disabled') {
            view.click('sink-trigger-menu-view-opts-trigger');
          }
          if (scene.id !== 'trigger-menu-placements-variants') {
            expect(() => checkPattern(view, 'menu')).not.toThrow();
          }
        } finally {
          view.dispose();
        }
      }
    }
  });
});
