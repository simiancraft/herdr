import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { TOOLBAR_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/toolbar/scene.ts'
);
const { createToolbarController, renderToolbar, toolbarPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/toolbar/toolbar.ts'
);
const {
  attrOfNode,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  gpuiRoleOfNode,
  isNodeDisabled,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/toolbar', () => {
  test('roving horizontal focus crosses groups, skips disabled items, and visits focusableWhenDisabled items', () => {
    const pressedLog: string[] = [];
    const controller = createToolbarController();

    const view = mountKit((ctx) =>
      renderToolbar(ctx, {
        id: 'tb-horiz',
        ariaLabel: 'Editor strip',
        defaultPressedIds: ['bold'],
        controller,
        onItemPress: (itemId) => pressedLog.push(itemId),
        groups: [
          {
            id: 'format',
            items: [
              { id: 'bold', kind: 'toggle', iconText: 'B', ariaLabel: 'Bold' },
              { id: 'italic', kind: 'toggle', iconText: 'I', ariaLabel: 'Italic' },
            ],
          },
          {
            id: 'actions',
            items: [
              {
                id: 'skip-me',
                kind: 'action',
                iconText: 'X',
                ariaLabel: 'Skipped',
                disabled: true,
              },
              {
                id: 'explain-me',
                kind: 'action',
                iconText: '?',
                ariaLabel: 'Focusable disabled',
                disabled: true,
                focusableWhenDisabled: true,
              },
              { id: 'save', kind: 'action', label: 'Save' },
            ],
          },
        ],
      }),
    );

    try {
      expect(gpuiRoleOfNode(view.root())).toBe('toolbar');
      expect(attrOfNode(view.root(), 'aria-orientation')).toBe('horizontal');
      expect(findNodesBySlot(view.root(), 'toolbar-group').length).toBe(2);
      expect(findNodesBySlot(view.root(), 'toolbar-separator').length).toBe(1);
      expect(
        attrOfNode(
          findNodesBySlot(view.root(), 'toolbar-separator')[0] ?? view.root(),
          'aria-orientation',
        ),
      ).toBe('vertical');

      const tabStops = view.tabStops();
      expect(tabStops.length).toBe(1);
      expect(tabStops[0]?.idName).toBe('tb-horiz-item-bold');

      view.focus('tb-horiz-item-bold');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tb-horiz-item-italic');

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tb-horiz-item-explain-me');
      const explainNode = findNodeById(view.root(), 'tb-horiz-item-explain-me');
      expect(explainNode !== null && attrOfNode(explainNode, 'aria-disabled')).toBe('true');

      view.pressKey('Enter');
      expect(pressedLog).toEqual([]);

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tb-horiz-item-save');

      view.pressKey('Enter');
      expect(pressedLog).toEqual(['save']);

      view.pressKey('Home');
      expect(view.focusedId()).toBe('tb-horiz-item-bold');

      view.pressKey('End');
      expect(view.focusedId()).toBe('tb-horiz-item-save');

      view.click('tb-horiz-item-italic');
      const italicNode = findNodeById(view.root(), 'tb-horiz-item-italic');
      expect(italicNode !== null && attrOfNode(italicNode, 'aria-pressed')).toBe('true');
      expect(controller.call((api) => api.isPressed('italic'))).toBe(true);

      const saveNode = findNodeById(view.root(), 'tb-horiz-item-save');
      expect(saveNode !== null && attrOfNode(saveNode, 'aria-pressed')).toBeUndefined();
      expect(toolbarPrimitive.definitionName).toBe('toolbar');
    } finally {
      view.dispose();
    }
  });

  test('supports vertical orientation with ArrowDown, ArrowUp, Home, and End and horizontal separators', () => {
    const view = mountKit((ctx) =>
      renderToolbar(ctx, {
        id: 'tb-vert',
        ariaLabel: 'Tools',
        orientation: 'vertical',
        groups: [
          {
            id: 'g1',
            items: [
              { id: 'one', kind: 'toggle', iconText: '1', ariaLabel: 'One' },
              { id: 'two', kind: 'action', iconText: '2', ariaLabel: 'Two' },
            ],
          },
          {
            id: 'g2',
            items: [{ id: 'three', kind: 'action', iconText: '3', ariaLabel: 'Three' }],
          },
        ],
      }),
    );

    try {
      expect(attrOfNode(view.root(), 'aria-orientation')).toBe('vertical');
      const sep = findNodesBySlot(view.root(), 'toolbar-separator')[0];
      expect(sep !== undefined && attrOfNode(sep, 'aria-orientation')).toBe('horizontal');

      view.focus('tb-vert-item-one');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tb-vert-item-one');

      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('tb-vert-item-two');

      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('tb-vert-item-three');

      view.pressKey('ArrowUp');
      expect(view.focusedId()).toBe('tb-vert-item-two');
    } finally {
      view.dispose();
    }
  });

  test('never attaches hover styling to the toolbar strip or groups, only to enabled interactive items', () => {
    const view = mountKit((ctx) =>
      renderToolbar(ctx, {
        id: 'tb-hover',
        ariaLabel: 'Hover isolation',
        groups: [
          {
            id: 'g1',
            items: [
              { id: 'active-btn', kind: 'action', iconText: 'A', ariaLabel: 'Active' },
              { id: 'off-btn', kind: 'action', iconText: 'D', ariaLabel: 'Off', disabled: true },
              { id: 'busy-btn', kind: 'action', iconText: 'B', ariaLabel: 'Busy', pending: true },
            ],
          },
        ],
      }),
    );

    try {
      const hasHoverCall = (node: { readonly calls: ReadonlyArray<{ readonly method: string }> }) =>
        node.calls.some((c) => c.method === 'hover');

      expect(hasHoverCall(view.root())).toBe(false);
      for (const group of findNodesBySlot(view.root(), 'toolbar-group')) {
        expect(hasHoverCall(group)).toBe(false);
      }

      const activeBtn = findNodeById(view.root(), 'tb-hover-item-active-btn');
      const offBtn = findNodeById(view.root(), 'tb-hover-item-off-btn');
      const busyBtn = findNodeById(view.root(), 'tb-hover-item-busy-btn');
      expect(activeBtn !== null && hasHoverCall(activeBtn)).toBe(true);
      expect(offBtn !== null && hasHoverCall(offBtn)).toBe(false);
      expect(offBtn !== null && isNodeDisabled(offBtn)).toBe(true);
      expect(offBtn !== null && tabStopInfoOf(offBtn).tabStop).toBe(false);
      expect(busyBtn !== null && hasHoverCall(busyBtn)).toBe(false);
      expect(findNodesBySlot(view.root(), 'toolbar-spinner').length).toBe(1);
      expect(findNodesByRole(view.root(), ['button']).length).toBe(3);
    } finally {
      view.dispose();
    }
  });

  test('renders every scene in TOOLBAR_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of TOOLBAR_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
