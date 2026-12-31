import { describe, expect, test } from 'bun:test';
import type {
  NavigationMenuChangeReason,
  NavigationMenuItem,
  NavigationMenuOpenReason,
  NavigationMenuSubItem,
} from '../../../../src/lib/simian-herdr-ui/components/navigation-menu/navigation-menu.ts';
import type { ChangeDetails } from '../../../../src/lib/simian-herdr-ui/store.ts';
import type { MountedTreeDriver } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { createNavigationMenuController, navigationMenuPrimitive, renderNavigationMenu } =
  await import('../../../../src/lib/simian-herdr-ui/components/navigation-menu/navigation-menu.ts');
const { NAVIGATION_MENU_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/navigation-menu/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  isNodeDisabled,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

function attrById(view: MountedTreeDriver, id: string, attr: string): string | undefined {
  const node = findNodeById(view.root(), id);
  expect(node).not.toBeNull();
  return node !== null ? attrOfNode(node, attr) : undefined;
}

const HORIZONTAL_FIXTURE: readonly NavigationMenuItem[] = [
  { id: 'universe', label: 'Universe', glyph: '◎' },
  { id: 'locked', label: 'Restricted', glyph: '◌', disabled: true },
  {
    id: 'diagnostics',
    label: 'Diagnostics',
    glyph: '△',
    badge: 3,
    items: [
      { id: 'diag-telemetry', label: 'Telemetry', description: 'Frame metrics.' },
      { id: 'diag-locked', label: 'Paused Traces', description: 'Unavailable.', disabled: true },
      { id: 'diag-logs', label: 'Event Log', description: 'Runtime logs.', badge: 12 },
    ] satisfies readonly NavigationMenuSubItem[],
  },
  { id: 'settings', label: 'Settings', glyph: '⚙' },
];

describe('components/navigation-menu', () => {
  test('roves with ArrowRight, ArrowLeft, Home, and End across links and triggers while skipping disabled items and preserving aria-current', () => {
    const view = mountKit((ctx) =>
      renderNavigationMenu(ctx, {
        id: 'nav-horiz',
        ariaLabel: 'Primary navigation',
        defaultValue: 'universe',
        items: HORIZONTAL_FIXTURE,
      }),
    );

    try {
      expect(navigationMenuPrimitive.definitionName).toBe('navigation-menu');
      expect(roleOfNode(view.root())).toBe('navigation');
      expect(attrOfNode(view.root(), 'aria-label')).toBe('Primary navigation');
      expect(findNodesByRole(view.root(), ['list']).length).toBe(1);
      expect(findNodesByRole(view.root(), ['listitem']).length).toBe(4);
      expect(findDuplicateIds(view.root())).toEqual([]);

      const universeLink = findNodeById(view.root(), 'nav-horiz-link-universe');
      const lockedLink = findNodeById(view.root(), 'nav-horiz-link-locked');
      const diagTrigger = findNodeById(view.root(), 'nav-horiz-trigger-diagnostics');
      const settingsLink = findNodeById(view.root(), 'nav-horiz-link-settings');

      expect(universeLink).not.toBeNull();
      expect(lockedLink).not.toBeNull();
      expect(diagTrigger).not.toBeNull();
      expect(settingsLink).not.toBeNull();
      if (
        universeLink === null ||
        lockedLink === null ||
        diagTrigger === null ||
        settingsLink === null
      ) {
        return;
      }

      expect(roleOfNode(universeLink)).toBe('link');
      expect(attrOfNode(universeLink, 'aria-current')).toBe('page');
      expect(tabStopInfoOf(universeLink)).toEqual({ tabIndex: 0, tabStop: true });

      expect(isNodeDisabled(lockedLink)).toBe(true);
      expect(attrOfNode(lockedLink, 'aria-disabled')).toBe('true');
      expect(tabStopInfoOf(lockedLink).tabStop).toBe(false);

      expect(roleOfNode(diagTrigger)).toBe('button');
      expect(attrOfNode(diagTrigger, 'aria-expanded')).toBe('false');
      expect(attrOfNode(diagTrigger, 'aria-controls')).toBeUndefined();
      expect(attrOfNode(diagTrigger, 'aria-current')).toBeUndefined();
      expect(tabStopInfoOf(diagTrigger)).toEqual({ tabIndex: -1, tabStop: false });

      // Roving across destinations skips disabled 'locked' and never overwrites current 'universe'.
      view.focus('nav-horiz-link-universe');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('nav-horiz-trigger-diagnostics');
      expect(attrById(view, 'nav-horiz-link-universe', 'aria-current')).toBe('page');
      expect(attrById(view, 'nav-horiz-trigger-diagnostics', 'aria-current')).toBeUndefined();

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('nav-horiz-link-settings');
      expect(attrById(view, 'nav-horiz-link-universe', 'aria-current')).toBe('page');
      expect(attrById(view, 'nav-horiz-link-settings', 'aria-current')).toBeUndefined();

      // Loops forward back to 'universe', then backward to 'settings'.
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('nav-horiz-link-universe');

      view.pressKey('ArrowLeft');
      expect(view.focusedId()).toBe('nav-horiz-link-settings');

      view.pressKey('Home');
      expect(view.focusedId()).toBe('nav-horiz-link-universe');

      view.pressKey('End');
      expect(view.focusedId()).toBe('nav-horiz-link-settings');
      expect(attrById(view, 'nav-horiz-link-universe', 'aria-current')).toBe('page');
    } finally {
      view.dispose();
    }
  });

  test('roves vertically with ArrowDown, ArrowUp, Home, and End without overwriting current location and activates via Enter, Space, and click', () => {
    const selectedLog: string[] = [];
    const pressedLog: string[] = [];
    const changeEvents: Array<{
      value: string;
      reason: NavigationMenuChangeReason;
      source: string;
    }> = [];

    const view = mountKit((ctx) =>
      renderNavigationMenu(ctx, {
        id: 'nav-vert',
        orientation: 'vertical',
        defaultValue: 'nodes',
        onSelect: (id) => selectedLog.push(id),
        onValueChange: (val, details: ChangeDetails<NavigationMenuChangeReason>) => {
          changeEvents.push({ value: val, reason: details.reason, source: details.source });
        },
        items: [
          { id: 'nodes', label: 'Nodes', glyph: '◉', onPress: () => pressedLog.push('nodes') },
          {
            id: 'disabled-row',
            label: 'Offline',
            disabled: true,
            onPress: () => pressedLog.push('off'),
          },
          { id: 'queues', label: 'Queues', badge: 7, onPress: () => pressedLog.push('queues') },
          { id: 'prefs', label: 'Preferences', onPress: () => pressedLog.push('prefs') },
        ],
      }),
    );

    try {
      view.focus('nav-vert-link-nodes');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('nav-vert-link-queues');
      expect(attrById(view, 'nav-vert-link-nodes', 'aria-current')).toBe('page');
      expect(attrById(view, 'nav-vert-link-queues', 'aria-current')).toBeUndefined();

      view.pressKey('End');
      expect(view.focusedId()).toBe('nav-vert-link-prefs');
      view.pressKey('ArrowUp');
      expect(view.focusedId()).toBe('nav-vert-link-queues');
      view.pressKey('Home');
      expect(view.focusedId()).toBe('nav-vert-link-nodes');

      // Explicit Enter on 'queues' commits it as the new current location.
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('nav-vert-link-queues');
      view.pressKey('Enter');
      expect(attrById(view, 'nav-vert-link-nodes', 'aria-current')).toBeUndefined();
      expect(attrById(view, 'nav-vert-link-queues', 'aria-current')).toBe('page');

      // Space commits 'prefs'.
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('nav-vert-link-prefs');
      view.pressKey('Space');
      expect(attrById(view, 'nav-vert-link-prefs', 'aria-current')).toBe('page');

      // Disabled item ignores click; enabled item commits on click.
      view.click('nav-vert-link-disabled-row');
      expect(attrById(view, 'nav-vert-link-prefs', 'aria-current')).toBe('page');

      view.click('nav-vert-link-nodes');
      expect(attrById(view, 'nav-vert-link-nodes', 'aria-current')).toBe('page');

      expect(selectedLog).toEqual(['queues', 'prefs', 'nodes']);
      expect(pressedLog).toEqual(['queues', 'prefs', 'nodes']);
      expect(changeEvents).toEqual([
        { value: 'queues', reason: 'item-press', source: 'keyboard' },
        { value: 'prefs', reason: 'item-press', source: 'keyboard' },
        { value: 'nodes', reason: 'item-press', source: 'pointer' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('opens expandable sub-destination panel without changing current location, navigates sub-links, restores trigger focus on Escape, and marks parent section selected when a child is committed', () => {
    const returnedFocus: string[] = [];
    const openEvents: Array<{ openId: string | null; reason: NavigationMenuOpenReason }> = [];
    const tokens = resolveKitTokens();

    const view = mountKit((ctx) =>
      renderNavigationMenu(ctx, {
        id: 'nav-sub',
        defaultValue: 'universe',
        items: HORIZONTAL_FIXTURE,
        onReturnFocus: (addr) => returnedFocus.push(addr),
        onOpenIdChange: (next, details) =>
          openEvents.push({ openId: next, reason: details.reason }),
      }),
    );

    try {
      const triggerAddress = formatPartAddress('nav-sub', 'trigger', 'diagnostics');

      // Focus Diagnostics trigger and open its sub-panel via Enter.
      view.focus('nav-sub-trigger-diagnostics');
      view.pressKey('Enter');

      const openTrigger = findNodeById(view.root(), 'nav-sub-trigger-diagnostics');
      const viewport = findNodeById(view.root(), 'nav-sub-viewport-diagnostics');
      const subList = findNodeById(view.root(), 'nav-sub-sublist-diagnostics');
      const universe = findNodeById(view.root(), 'nav-sub-link-universe');

      expect(openTrigger).not.toBeNull();
      expect(viewport).not.toBeNull();
      expect(subList).not.toBeNull();
      expect(universe).not.toBeNull();
      if (openTrigger === null || viewport === null || subList === null || universe === null) {
        return;
      }

      // Opening the preview panel preserves 'universe' as the committed current location.
      expect(attrOfNode(universe, 'aria-current')).toBe('page');
      expect(attrOfNode(openTrigger, 'aria-expanded')).toBe('true');
      expect(attrOfNode(openTrigger, 'aria-controls')).toBe('nav-sub-viewport-diagnostics');
      expect(attrOfNode(openTrigger, 'aria-current')).toBeUndefined();
      expect(roleOfNode(subList)).toBe('list');
      expect(attrOfNode(subList, 'aria-labelledby')).toBe('nav-sub-trigger-diagnostics');
      expect(findNodesBySlot(view.root(), 'navigation-menu-subDescription').length).toBe(3);

      // ArrowDown from open horizontal trigger moves into the first enabled sub-link.
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('nav-sub-sublink-diag-telemetry');

      // ArrowDown inside sub-list skips disabled 'diag-locked'.
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('nav-sub-sublink-diag-logs');

      // Moving inside the sub-panel still preserves 'universe' as committed current location.
      expect(attrById(view, 'nav-sub-link-universe', 'aria-current')).toBe('page');

      // Escape closes the sub-panel and returns keyboard focus to the parent trigger.
      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'nav-sub-viewport-diagnostics')).toBeNull();
      expect(view.focusedId()).toBe('nav-sub-trigger-diagnostics');
      expect(view.host.focusedPartAddress()).toBe(triggerAddress);
      expect(returnedFocus).toEqual([triggerAddress]);
      expect(attrById(view, 'nav-sub-trigger-diagnostics', 'aria-expanded')).toBe('false');
      expect(attrById(view, 'nav-sub-link-universe', 'aria-current')).toBe('page');

      // Reopen via click and dismiss via outside press without altering committed location.
      view.click('nav-sub-trigger-diagnostics');
      const mountedViewport = findNodeById(view.root(), 'nav-sub-viewport-diagnostics');
      expect(mountedViewport).not.toBeNull();
      const outHandler =
        mountedViewport !== null
          ? readLastCallArg(mountedViewport, 'on_mouse_down_out')
          : undefined;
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
      view.rerender();
      expect(findNodeById(view.root(), 'nav-sub-viewport-diagnostics')).toBeNull();

      // Reopen and explicitly activate 'diag-logs': commits child, marks parent section selected, and closes anchored popup.
      view.click('nav-sub-trigger-diagnostics');
      view.click('nav-sub-sublink-diag-logs');
      expect(findNodeById(view.root(), 'nav-sub-viewport-diagnostics')).toBeNull();
      expect(attrById(view, 'nav-sub-link-universe', 'aria-current')).toBeUndefined();
      const selectedTrigger = findNodeById(view.root(), 'nav-sub-trigger-diagnostics');
      expect(selectedTrigger).not.toBeNull();
      if (selectedTrigger !== null) {
        expect(attrOfNode(selectedTrigger, 'aria-current')).toBe('true');
        expect(attrOfNode(selectedTrigger, 'data-current')).toBe('');
        const bottomEdge = findNodeById(selectedTrigger, 'nav-sub-trigger-diagnostics-edge-bottom');
        expect(bottomEdge).not.toBeNull();
        if (bottomEdge !== null) {
          expect(readLastCallArg(bottomEdge, 'bg')).toBe(tokens.colors.accent);
        }
      }

      // Reopening the section shows aria-current="page" on the committed child sub-link.
      view.click('nav-sub-trigger-diagnostics');
      expect(attrById(view, 'nav-sub-sublink-diag-logs', 'aria-current')).toBe('page');
      expect(attrById(view, 'nav-sub-sublink-diag-telemetry', 'aria-current')).toBeUndefined();
      expect(openEvents.map((e) => e.reason)).toEqual([
        'trigger-key',
        'escape-key',
        'trigger-press',
        'outside-press',
        'trigger-press',
        'navigation-select',
        'trigger-press',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('supports controlled value and openId, cancelable callbacks, custom zones, and imperative controller', () => {
    const controller = createNavigationMenuController();
    const state: { value: string; openId: string | null } = { value: 'alpha', openId: null };
    let cancelValue = true;

    const view = mountKit((ctx) =>
      renderNavigationMenu(ctx, {
        id: 'nav-ctrl',
        value: state.value,
        openId: state.openId,
        controller,
        onValueChange: (next, details) => {
          if (cancelValue) {
            details.cancel();
            return;
          }
          state.value = next;
        },
        onOpenIdChange: (next) => {
          state.openId = next;
        },
        items: [
          {
            id: 'alpha',
            label: 'Alpha',
            labelZone: div().id('nav-ctrl-alpha-zone').child('Alpha Zone'),
            badgeZone: div().id('nav-ctrl-alpha-badge').child('9'),
          },
          {
            id: 'beta',
            label: 'Beta',
            items: [{ id: 'beta-1', label: 'Beta One' }],
          },
        ],
      }),
    );

    try {
      expect(findNodeById(view.root(), 'nav-ctrl-alpha-zone')).not.toBeNull();
      expect(findNodeById(view.root(), 'nav-ctrl-alpha-badge')).not.toBeNull();

      expect(controller.call((api) => api.select('beta-1'))).toBe(false);
      expect(state.value).toBe('alpha');

      expect(controller.call((api) => api.openPanel('beta'))).toBe(true);
      expect(state.openId).toBe('beta');
      view.rerender();
      expect(findNodeById(view.root(), 'nav-ctrl-viewport-beta')).not.toBeNull();

      cancelValue = false;
      expect(controller.call((api) => api.select('beta-1'))).toBe(true);
      expect(state.value).toBe('beta-1');
      view.rerender();
      expect(controller.call((api) => api.isCurrent('beta-1'))).toBe(true);
      expect(controller.call((api) => api.isSectionSelected('beta'))).toBe(true);
    } finally {
      view.dispose();
    }
  });

  test('resolves distinct neutral skin rules and renders all NAVIGATION_MENU_CATALOGUE_ENTRY scenes cleanly', () => {
    const tokens = resolveKitTokens();

    const horizSelected = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'navigation-menu',
      part: 'link',
      variant: 'horizontal',
      states: ['selected'],
    });
    expect(horizSelected.edgeRules?.bottom).toEqual({
      width: tokens.stroke.strong,
      color: tokens.colors.accent,
    });
    expect(horizSelected.edgeRules?.left).toBeUndefined();

    const vertSelected = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'navigation-menu',
      part: 'link',
      variant: 'vertical',
      states: ['selected'],
    });
    expect(vertSelected.edgeRules?.left).toEqual({
      width: tokens.stroke.strong,
      color: tokens.colors.accent,
    });
    expect(vertSelected.edgeRules?.bottom).toBeNull();

    const openPreview = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'navigation-menu',
      part: 'trigger',
      variant: 'horizontal',
      states: ['open'],
    });
    expect(openPreview.bg).toBe(tokens.colors.raised);
    expect(openPreview.edgeRules?.bottom).toBeUndefined();

    const selectedFocused = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'navigation-menu',
      part: 'link',
      variant: 'horizontal',
      states: ['selected', 'focused'],
    });
    expect(selectedFocused.focusRing?.frameColor).toBe(tokens.colors.focusRing);
    expect(selectedFocused.focusRing?.inset).toBe(tokens.stroke.strong);

    expect(NAVIGATION_MENU_CATALOGUE_ENTRY.id).toBe('navigation-menu');
    expect(NAVIGATION_MENU_CATALOGUE_ENTRY.title).toBe('Navigation Menu');
    expect(NAVIGATION_MENU_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(NAVIGATION_MENU_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const density of ['regular', 'compact'] as const) {
      for (const scene of NAVIGATION_MENU_CATALOGUE_ENTRY.scenes) {
        const view = mountKit((ctx) => scene.render(ctx), { density });
        try {
          expect(view.root().childNodes.length).toBeGreaterThan(0);
          expect(findDuplicateIds(view.root())).toEqual([]);
          if (scene.id === 'navigation-menu-horizontal-preview') {
            const universe = findNodeById(view.root(), 'sink-nav-horizontal-link-universe');
            const diag = findNodeById(view.root(), 'sink-nav-horizontal-trigger-diagnostics');
            const diagViewport = findNodeById(
              view.root(),
              'sink-nav-horizontal-viewport-diagnostics',
            );
            expect(universe !== null && attrOfNode(universe, 'aria-current')).toBe('page');
            expect(diag !== null && attrOfNode(diag, 'aria-expanded')).toBe('true');
            expect(diag !== null && attrOfNode(diag, 'aria-current')).toBeUndefined();
            expect(diagViewport).not.toBeNull();
            if (diagViewport !== null) {
              expect(collectNodeText(diagViewport).includes('Telemetry')).toBe(true);
            }
          }
        } finally {
          view.dispose();
        }
      }
    }
  });
});
