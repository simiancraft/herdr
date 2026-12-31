import { describe, expect, test } from 'bun:test';
import type { Context } from 'gpui-kit';
import type {
  MenubarHeading,
  MenubarOptions,
} from '../../../../src/lib/simian-herdr-ui/components/menubar/menubar.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createMenubarController, menubarPrimitive, renderMenubar } = await import(
  '../../../../src/lib/simian-herdr-ui/components/menubar/menubar.ts'
);
const { MENUBAR_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/menubar/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const {
  attrOfNode,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  gpuiRoleOfNode,
  isNodeDisabled,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

const TEST_HEADINGS: readonly MenubarHeading[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      { id: 'new-pane', label: 'New pane', shortcutKeys: ['Ctrl', 'N'] },
      { id: 'save-layout', label: 'Save layout', shortcutKeys: ['Ctrl', 'S'] },
    ],
  },
  {
    id: 'deploy',
    label: 'Deploy',
    disabled: true,
    items: [{ id: 'publish', label: 'Publish build' }],
  },
  {
    id: 'view',
    label: 'View',
    items: [
      { id: 'zoom-in', label: 'Zoom in', shortcutKeys: ['Ctrl', '+'] },
      { id: 'sidebar', kind: 'checkbox', label: 'Sidebar', checked: true },
    ],
  },
  {
    id: 'help',
    label: 'Help',
    items: [
      { id: 'shortcuts', label: 'Keyboard shortcuts' },
      { id: 'about', label: 'About console' },
    ],
  },
];

describe('components/menubar', () => {
  test('exposes WAI-ARIA menubar and menuitem semantics, conditional aria-controls, and neutral skin tokens', () => {
    const options: MenubarOptions = {
      id: 'mb-aria',
      ariaLabel: 'Application menu',
      headings: TEST_HEADINGS,
    };
    const view = mountKit((ctx) => renderMenubar(ctx, options));
    try {
      expect(menubarPrimitive.definitionName).toBe('menubar');
      const root = view.root();
      expect(roleOfNode(root)).toBe('menubar');
      expect(gpuiRoleOfNode(root)).toBe('menu_bar');
      expect(attrOfNode(root, 'aria-label')).toBe('Application menu');
      expect(attrOfNode(root, 'aria-orientation')).toBe('horizontal');

      const workspace = findNodeById(root, 'mb-aria-trigger-workspace');
      const deploy = findNodeById(root, 'mb-aria-trigger-deploy');
      const viewTrigger = findNodeById(root, 'mb-aria-trigger-view');
      expect(workspace).not.toBeNull();
      expect(deploy).not.toBeNull();
      expect(viewTrigger).not.toBeNull();
      if (workspace === null || deploy === null || viewTrigger === null) return;

      expect(roleOfNode(workspace)).toBe('menuitem');
      expect(gpuiRoleOfNode(workspace)).toBe('menu_item');
      expect(attrOfNode(workspace, 'aria-haspopup')).toBe('menu');
      expect(attrOfNode(workspace, 'aria-expanded')).toBe('false');
      expect(attrOfNode(workspace, 'aria-controls')).toBeUndefined();
      expect(tabStopInfoOf(workspace)).toEqual({ tabIndex: 0, tabStop: true });

      expect(attrOfNode(deploy, 'aria-disabled')).toBe('true');
      expect(isNodeDisabled(deploy)).toBe(true);
      expect(tabStopInfoOf(deploy).tabStop).toBe(false);

      expect(tabStopInfoOf(viewTrigger)).toEqual({ tabIndex: -1, tabStop: false });
      expect(findNodesByRole(root, ['menu']).length).toBe(0);

      // Verify neutral skin tokens for strip, active bottom edge rule, disabled ink, and inset focus ring.
      const tokens = resolveKitTokens();
      const rootStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'menubar',
        part: 'root',
      });
      expect(rootStyle.bg).toBe(tokens.colors.plate);
      expect(rootStyle.borderColor).toBe(tokens.colors.rule);

      const openFocusedStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'menubar',
        part: 'trigger',
        states: ['open', 'focused'],
      });
      expect(openFocusedStyle.edgeRules?.bottom?.color).toBe(tokens.colors.accent);
      expect(openFocusedStyle.focusRing?.inset).toBe(tokens.stroke.strong);

      const disabledStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'menubar',
        part: 'trigger',
        states: ['disabled'],
      });
      expect(disabledStyle.textColor).toBe(tokens.colors.disabled);
    } finally {
      view.dispose();
    }
  });

  test('roves horizontally with ArrowRight, ArrowLeft, Home, and End while skipping disabled headings', () => {
    const controller = createMenubarController();
    const view = mountKit((ctx) =>
      renderMenubar(ctx, {
        id: 'mb-rove',
        ariaLabel: 'Main menu',
        controller,
        headings: TEST_HEADINGS,
      }),
    );

    try {
      view.focus('mb-rove-trigger-workspace');

      // ArrowRight skips disabled Deploy heading and lands on View.
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('mb-rove-trigger-view');
      expect(controller.call((api) => api.getOpenMenuId())).toBeNull();

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('mb-rove-trigger-help');

      // Loops from last enabled heading back to first.
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('mb-rove-trigger-workspace');

      // Loops backward from first to last enabled heading.
      view.pressKey('ArrowLeft');
      expect(view.focusedId()).toBe('mb-rove-trigger-help');

      // ArrowLeft skips disabled Deploy on the way back to Workspace.
      view.pressKey('ArrowLeft');
      expect(view.focusedId()).toBe('mb-rove-trigger-view');
      view.pressKey('ArrowLeft');
      expect(view.focusedId()).toBe('mb-rove-trigger-workspace');

      view.pressKey('End');
      expect(view.focusedId()).toBe('mb-rove-trigger-help');

      view.pressKey('Home');
      expect(view.focusedId()).toBe('mb-rove-trigger-workspace');
      expect(findNodesByRole(view.root(), ['menu']).length).toBe(0);
    } finally {
      view.dispose();
    }
  });

  test('opens heading renderMenu via ArrowDown, Enter, and Space, and switches open menus on ArrowRight and ArrowLeft', () => {
    const openLog: Array<{ id: string | null; reason: string }> = [];
    const controller = createMenubarController();
    const view = mountKit((ctx) =>
      renderMenubar(ctx, {
        id: 'mb-open',
        ariaLabel: 'Application menu',
        controller,
        headings: TEST_HEADINGS,
        onOpenMenuIdChange: (menuId, details) => {
          openLog.push({ id: menuId, reason: details.reason });
        },
      }),
    );

    try {
      // ArrowDown opens Workspace menu and focuses its first enabled item.
      view.focus('mb-open-trigger-workspace');
      view.pressKey('ArrowDown');

      const wsTriggerOpen = findNodeById(view.root(), 'mb-open-trigger-workspace');
      expect(wsTriggerOpen !== null && attrOfNode(wsTriggerOpen, 'aria-expanded')).toBe('true');
      expect(wsTriggerOpen !== null && attrOfNode(wsTriggerOpen, 'aria-controls')).toBe(
        'mb-open-menu-workspace',
      );
      expect(findNodeById(view.root(), 'mb-open-menu-workspace')).not.toBeNull();
      expect(view.focusedId()).toBe('mb-open-menu-workspace-item-new-pane');

      // ArrowRight while inside an open renderMenu switches immediately to View (skipping disabled Deploy).
      view.pressKey('ArrowRight');
      expect(controller.call((api) => api.getOpenMenuId())).toBe('view');
      expect(findNodeById(view.root(), 'mb-open-menu-workspace')).toBeNull();
      expect(findNodeById(view.root(), 'mb-open-menu-view')).not.toBeNull();
      expect(view.focusedId()).toBe('mb-open-trigger-view');
      const viewTriggerOpen = findNodeById(view.root(), 'mb-open-trigger-view');
      expect(viewTriggerOpen !== null && attrOfNode(viewTriggerOpen, 'aria-expanded')).toBe('true');
      expect(viewTriggerOpen !== null && attrOfNode(viewTriggerOpen, 'aria-controls')).toBe(
        'mb-open-menu-view',
      );

      // ArrowRight from open View switches to Help; ArrowLeft switches back to View and Workspace.
      view.pressKey('ArrowRight');
      expect(controller.call((api) => api.getOpenMenuId())).toBe('help');
      expect(findNodeById(view.root(), 'mb-open-menu-help')).not.toBeNull();

      view.pressKey('ArrowLeft');
      expect(controller.call((api) => api.getOpenMenuId())).toBe('view');
      expect(findNodeById(view.root(), 'mb-open-menu-view')).not.toBeNull();

      // Close via Escape, then verify Enter and Space open the focused heading's menu.
      view.pressKey('Escape');
      expect(controller.call((api) => api.getOpenMenuId())).toBeNull();
      expect(view.focusedId()).toBe('mb-open-trigger-view');

      view.pressKey('Enter');
      expect(controller.call((api) => api.getOpenMenuId())).toBe('view');
      expect(findNodeById(view.root(), 'mb-open-menu-view')).not.toBeNull();

      view.pressKey('Escape');
      expect(controller.call((api) => api.getOpenMenuId())).toBeNull();
      expect(view.focusedId()).toBe('mb-open-trigger-view');

      view.pressKey('Space');
      expect(controller.call((api) => api.getOpenMenuId())).toBe('view');
      expect(findNodeById(view.root(), 'mb-open-menu-view')).not.toBeNull();

      expect(openLog.map((entry) => entry.reason)).toEqual([
        'trigger-key',
        'roving-switch',
        'roving-switch',
        'roving-switch',
        'escape-key',
        'trigger-key',
        'escape-key',
        'trigger-key',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('closes menu and restores focus to heading trigger on Escape and action selection inside renderMenu', () => {
    const actions: Array<{ headingId: string; itemId: string }> = [];
    const checkedChanges: Array<{ headingId: string; itemId: string; checked: boolean }> = [];
    const controller = createMenubarController();
    const view = mountKit((ctx) =>
      renderMenubar(ctx, {
        id: 'mb-close',
        ariaLabel: 'Application menu',
        controller,
        headings: TEST_HEADINGS,
        onAction: (headingId, itemId) => actions.push({ headingId, itemId }),
        onCheckedChange: (headingId, itemId, checked) =>
          checkedChanges.push({ headingId, itemId, checked }),
      }),
    );

    try {
      // Open Workspace with ArrowDown, move to second action, and press Escape inside renderMenu.
      view.focus('mb-close-trigger-workspace');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('mb-close-menu-workspace-item-new-pane');

      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('mb-close-menu-workspace-item-save-layout');

      view.pressKey('Escape');
      expect(controller.call((api) => api.getOpenMenuId())).toBeNull();
      expect(findNodeById(view.root(), 'mb-close-menu-workspace')).toBeNull();
      expect(view.focusedId()).toBe('mb-close-trigger-workspace');

      // Re-open Workspace and select an action via Enter -> closes menu and restores trigger focus.
      view.pressKey('Enter');
      expect(view.focusedId()).toBe('mb-close-menu-workspace-item-new-pane');
      view.pressKey('Enter');

      expect(actions).toEqual([{ headingId: 'workspace', itemId: 'new-pane' }]);
      expect(controller.call((api) => api.getOpenMenuId())).toBeNull();
      expect(findNodeById(view.root(), 'mb-close-menu-workspace')).toBeNull();
      expect(view.focusedId()).toBe('mb-close-trigger-workspace');

      // Open View, toggle checkbox item (stays interactive), then select action item via click.
      view.click('mb-close-trigger-view');
      expect(controller.call((api) => api.getOpenMenuId())).toBe('view');
      view.click('mb-close-menu-view-checkboxItem-sidebar');
      expect(checkedChanges).toEqual([{ headingId: 'view', itemId: 'sidebar', checked: false }]);
      expect(controller.call((api) => api.getOpenMenuId())).toBe('view');

      view.click('mb-close-menu-view-item-zoom-in');
      expect(actions).toEqual([
        { headingId: 'workspace', itemId: 'new-pane' },
        { headingId: 'view', itemId: 'zoom-in' },
      ]);
      expect(controller.call((api) => api.getOpenMenuId())).toBeNull();
      expect(view.focusedId()).toBe('mb-close-trigger-view');

      // Outside press dismisses an open submenu cleanly.
      view.click('mb-close-trigger-help');
      expect(controller.call((api) => api.getOpenMenuId())).toBe('help');
      const surface = findNodeById(view.root(), 'mb-close-popupSurface-help');
      expect(surface).not.toBeNull();
      if (surface !== null) {
        const outsideHandler = readLastCallArg(surface, 'on_mouse_down_out') as
          | ((ev: unknown, cx: Context) => void)
          | undefined;
        expect(typeof outsideHandler).toBe('function');
        let notified = 0;
        outsideHandler?.({}, {
          ...makeFakeContext(),
          notify: () => {
            notified += 1;
          },
        } as unknown as Context);
        expect(notified).toBe(1);
        view.rerender();
        expect(controller.call((api) => api.getOpenMenuId())).toBeNull();
        expect(findNodeById(view.root(), 'mb-close-menu-help')).toBeNull();
      }
    } finally {
      view.dispose();
    }
  });

  test('switches openMenuId on pointer hover only when a menu is already open and ignores disabled headings', () => {
    const controller = createMenubarController();
    const view = mountKit((ctx) =>
      renderMenubar(ctx, {
        id: 'mb-hover',
        ariaLabel: 'Hover menu',
        controller,
        headings: TEST_HEADINGS,
      }),
    );

    const triggerHover = (nodeId: string, hovered: boolean): number => {
      const node = findNodeById(view.root(), nodeId);
      expect(node).not.toBeNull();
      if (node === null) return 0;
      const handler = readLastCallArg(node, 'on_hover') as
        | ((isHovered: boolean, cx: Context) => void)
        | undefined;
      expect(typeof handler).toBe('function');
      let notified = 0;
      const fakeCx = {
        ...makeFakeContext(),
        notify: () => {
          notified += 1;
        },
      } as unknown as Context;
      handler?.(hovered, fakeCx);
      if (notified > 0) view.rerender();
      return notified;
    };

    try {
      // Hovering while closed does not open any menu.
      expect(triggerHover('mb-hover-trigger-view', true)).toBe(0);
      expect(controller.call((api) => api.getOpenMenuId())).toBeNull();

      // Open Workspace via click, then hover disabled Deploy -> stays on Workspace.
      view.click('mb-hover-trigger-workspace');
      expect(controller.call((api) => api.getOpenMenuId())).toBe('workspace');
      expect(triggerHover('mb-hover-trigger-deploy', true)).toBe(0);
      expect(controller.call((api) => api.getOpenMenuId())).toBe('workspace');

      // Hovering enabled View while Workspace is open switches cleanly to View.
      expect(triggerHover('mb-hover-trigger-view', true)).toBe(1);
      expect(controller.call((api) => api.getOpenMenuId())).toBe('view');
      expect(findNodeById(view.root(), 'mb-hover-menu-workspace')).toBeNull();
      expect(findNodeById(view.root(), 'mb-hover-menu-view')).not.toBeNull();

      // Hovering enabled Help switches cleanly to Help.
      expect(triggerHover('mb-hover-trigger-help', true)).toBe(1);
      expect(controller.call((api) => api.getOpenMenuId())).toBe('help');
      expect(findNodeById(view.root(), 'mb-hover-menu-help')).not.toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('supports controlled openMenuId and renders every scene in MENUBAR_CATALOGUE_ENTRY cleanly', () => {
    let controlledOpen: string | null = 'workspace';
    const controlledView = mountKit((ctx) =>
      renderMenubar(ctx, {
        id: 'mb-ctrl',
        ariaLabel: 'Controlled menubar',
        openMenuId: controlledOpen,
        onOpenMenuIdChange: (next) => {
          controlledOpen = next;
        },
        headings: TEST_HEADINGS,
      }),
    );

    try {
      expect(findNodeById(controlledView.root(), 'mb-ctrl-menu-workspace')).not.toBeNull();
      controlledView.focus('mb-ctrl-trigger-workspace');
      controlledView.pressKey('ArrowRight');
      controlledView.rerender();
      expect(controlledOpen).toBe('view');
      expect(findNodeById(controlledView.root(), 'mb-ctrl-menu-view')).not.toBeNull();
    } finally {
      controlledView.dispose();
    }

    expect(MENUBAR_CATALOGUE_ENTRY.id).toBe('menubar');
    expect(MENUBAR_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(MENUBAR_CATALOGUE_ENTRY.parts).toEqual([
      'root',
      'itemWrapper',
      'trigger',
      'triggerLabel',
      'indicator',
      'popupSurface',
    ]);
    expect(MENUBAR_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of MENUBAR_CATALOGUE_ENTRY.scenes) {
      const sceneView = mountKit((ctx) => scene.render(ctx));
      try {
        expect(sceneView.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(sceneView.root())).toEqual([]);
        if (findNodesByRole(sceneView.root(), ['menu']).length > 0) {
          expect(() => checkPattern(sceneView, 'menu')).not.toThrow();
        }
      } finally {
        sceneView.dispose();
      }
    }
  });
});
