import { describe, expect, test } from 'bun:test';
import type { TreeNode } from '../../../../src/lib/simian-herdr-ui/components/tree/tree.ts';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { createTreeController, renderTree, treePrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tree/tree.ts'
);
const { TREE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tree/scene.ts'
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
  findNodesByRole,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

function requireNode(root: InspectableNode, id: string): InspectableNode {
  const node = findNodeById(root, id);
  if (node === null) {
    throw new Error(`Expected node #${id} to exist in rendered tree`);
  }
  return node;
}

const DEEP_TREE: readonly TreeNode[] = [
  {
    id: 'orion',
    label: 'Orion Sector',
    detail: '2 reaches',
    children: [
      {
        id: 'carina',
        label: 'Carina Reach',
        detail: '1 relay',
        children: [
          {
            id: 'borealis',
            label: 'Relay Borealis',
            detail: 'Active',
            children: [
              { id: 'beacon', label: 'Beacon Core', detail: '14 ms' },
              { id: 'sensor', label: 'Sensor Array', detail: '19 ms' },
            ],
          },
        ],
      },
      {
        id: 'offline',
        label: 'Offline Relay',
        detail: 'Locked',
        disabled: true,
        children: [{ id: 'offline-child', label: 'Dead Channel', detail: 'Offline' }],
      },
      { id: 'cygnus', label: 'Cygnus Dock', detail: '28 ms' },
    ],
  },
  {
    id: 'vela',
    label: 'Vela Sector',
    detail: 'Collapsed',
    children: [{ id: 'vela-buoy', label: 'Vela Buoy', detail: '45 ms' }],
  },
  { id: 'summary', label: 'Sector Ledger', detail: '3 entries' },
];

describe('components/tree', () => {
  test('passes WAI-ARIA tree pattern check in single and multiple selection modes', () => {
    const singleView = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-pat-single',
        ariaLabel: 'Sector hierarchy',
        defaultExpandedKeys: ['orion'],
        defaultSelectedKeys: ['orion'],
        nodes: DEEP_TREE,
      }),
    );
    try {
      const treeRole = findNodesByRole(singleView.root(), ['tree'])[0];
      expect(treeRole).toBeDefined();
      if (treeRole) expect(gpuiRoleOfNode(treeRole)).toBe('tree');
      expect(() => checkPattern(singleView, 'tree')).not.toThrow();
    } finally {
      singleView.dispose();
    }

    const multiView = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-pat-multi',
        ariaLabel: 'Multi-select sectors',
        selectionMode: 'multiple',
        defaultExpandedKeys: ['orion'],
        defaultSelectedKeys: ['carina', 'cygnus'],
        nodes: DEEP_TREE,
      }),
    );
    try {
      const treeRole = findNodesByRole(multiView.root(), ['tree'])[0];
      expect(treeRole).toBeDefined();
      if (treeRole) expect(attrOfNode(treeRole, 'aria-multiselectable')).toBe('true');
      expect(() => checkPattern(multiView, 'tree')).not.toThrow();
    } finally {
      multiView.dispose();
    }
  });

  test('navigates ArrowRight expand, into child, ArrowLeft to parent, and ArrowLeft collapse with valid ARIA attributes', () => {
    const controller = createTreeController();
    const expansionEvents: Array<{ keys: readonly string[]; reason: string; source: string }> = [];
    const view = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-nav',
        ariaLabel: 'Discovery tree',
        controller,
        onExpandedKeysChange: (keys, details) => {
          expansionEvents.push({ keys, reason: details.reason, source: details.source });
        },
        nodes: DEEP_TREE,
      }),
    );

    try {
      // Initially collapsed: only top-level nodes visible.
      expect(findNodesByRole(view.root(), ['treeitem']).length).toBe(3);

      const orionInit = requireNode(view.root(), 'tree-nav-item-orion');
      const summaryInit = requireNode(view.root(), 'tree-nav-item-summary');
      expect(gpuiRoleOfNode(orionInit)).toBe('tree_item');
      expect(attrOfNode(orionInit, 'aria-expanded')).toBe('false');
      expect(attrOfNode(orionInit, 'aria-level')).toBe('1');
      expect(attrOfNode(orionInit, 'aria-posinset')).toBe('1');
      expect(attrOfNode(orionInit, 'aria-setsize')).toBe('3');
      // Leaf nodes must never emit aria-expanded.
      expect(attrOfNode(summaryInit, 'aria-expanded')).toBeUndefined();

      // ArrowRight expands collapsed branch Orion while keeping focus on Orion.
      view.focus('tree-nav-item-orion');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tree-nav-item-orion');
      expect(attrOfNode(requireNode(view.root(), 'tree-nav-item-orion'), 'aria-expanded')).toBe(
        'true',
      );
      expect(findNodeById(view.root(), 'tree-nav-item-carina')).not.toBeNull();

      // ArrowRight again moves focus into first enabled child (Carina Reach).
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tree-nav-item-carina');
      const carinaNode = requireNode(view.root(), 'tree-nav-item-carina');
      expect(attrOfNode(carinaNode, 'aria-level')).toBe('2');
      expect(attrOfNode(carinaNode, 'aria-posinset')).toBe('1');
      expect(attrOfNode(carinaNode, 'aria-setsize')).toBe('3');
      expect(attrOfNode(carinaNode, 'aria-expanded')).toBe('false');

      // ArrowDown skips disabled branch Offline Relay and lands on Cygnus Dock.
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('tree-nav-item-cygnus');
      expect(attrOfNode(requireNode(view.root(), 'tree-nav-item-offline'), 'aria-disabled')).toBe(
        'true',
      );

      // ArrowUp returns to Carina Reach, skipping Offline Relay.
      view.pressKey('ArrowUp');
      expect(view.focusedId()).toBe('tree-nav-item-carina');

      // End moves to last visible enabled node; Home moves to first visible enabled node.
      view.pressKey('End');
      expect(view.focusedId()).toBe('tree-nav-item-summary');
      view.pressKey('Home');
      expect(view.focusedId()).toBe('tree-nav-item-orion');

      // ArrowRight into Carina, ArrowLeft back to Orion, ArrowLeft collapses Orion.
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('tree-nav-item-carina');
      view.pressKey('ArrowLeft');
      expect(view.focusedId()).toBe('tree-nav-item-orion');
      view.pressKey('ArrowLeft');
      expect(view.focusedId()).toBe('tree-nav-item-orion');
      expect(attrOfNode(requireNode(view.root(), 'tree-nav-item-orion'), 'aria-expanded')).toBe(
        'false',
      );
      expect(findNodeById(view.root(), 'tree-nav-item-carina')).toBeNull();

      expect(expansionEvents).toEqual([
        { keys: ['orion'], reason: 'branch-key', source: 'keyboard' },
        { keys: [], reason: 'branch-key', source: 'keyboard' },
      ]);
      expect(treePrimitive.definitionName).toBe('tree');
    } finally {
      view.dispose();
    }
  });

  test('preserves full four-level ancestry trail and detail readout in ancestryBar even after collapsing ancestors', () => {
    const controller = createTreeController();
    const view = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-ancestry',
        ariaLabel: 'Deep sector hierarchy',
        defaultExpandedKeys: ['orion', 'carina', 'borealis'],
        defaultSelectedKeys: ['beacon'],
        controller,
        nodes: DEEP_TREE,
      }),
    );

    try {
      const beacon = requireNode(view.root(), 'tree-ancestry-item-beacon');
      expect(attrOfNode(beacon, 'aria-level')).toBe('4');
      expect(attrOfNode(beacon, 'aria-selected')).toBe('true');

      // Level 4 indent uses tokens.space.s16 * 3 + rowInsetX.
      const tokens = resolveKitTokens();
      expect(readLastCallArg(beacon, 'pl')).toBe(
        tokens.density.regular.rowInsetX + tokens.space.s16 * 3,
      );

      const trailTextBefore = collectNodeText(
        findNodesBySlot(view.root(), 'tree-ancestryTrail')[0] as InspectableNode,
      ).join('');
      const detailTextBefore = collectNodeText(
        findNodesBySlot(view.root(), 'tree-ancestryDetail')[0] as InspectableNode,
      ).join('');
      expect(trailTextBefore).toBe('Orion Sector › Carina Reach › Relay Borealis › Beacon Core');
      expect(detailTextBefore).toBe('14 ms');

      // Collapse top-level ancestor Orion: Beacon Core is hidden, but ancestryBar preserves its full trail and detail.
      view.focus('tree-ancestry-item-orion');
      view.pressKey('ArrowLeft');
      expect(findNodeById(view.root(), 'tree-ancestry-item-beacon')).toBeNull();
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['beacon']);

      const trailTextAfter = collectNodeText(
        findNodesBySlot(view.root(), 'tree-ancestryTrail')[0] as InspectableNode,
      ).join('');
      const detailTextAfter = collectNodeText(
        findNodesBySlot(view.root(), 'tree-ancestryDetail')[0] as InspectableNode,
      ).join('');
      expect(trailTextAfter).toBe('Orion Sector › Carina Reach › Relay Borealis › Beacon Core');
      expect(detailTextAfter).toBe('14 ms');

      // Roving tab stop remains valid with exactly 1 visible stop after collapse.
      expect(view.tabStops().length).toBe(1);
    } finally {
      view.dispose();
    }
  });

  test('chevron click toggles branch without losing selection; item click selects and respects expandOnClick', () => {
    const controller = createTreeController();
    const view = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-click',
        ariaLabel: 'Clickable tree',
        defaultExpandedKeys: ['orion'],
        defaultSelectedKeys: ['cygnus'],
        controller,
        nodes: DEEP_TREE,
      }),
    );

    try {
      // Clicking Vela's chevron expands Vela while preserving Cygnus as the committed selection.
      const velaChevron = requireNode(view.root(), 'tree-click-chevron-vela');
      view.click(velaChevron);
      expect(controller.call((api) => api.isExpanded('vela'))).toBe(true);
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['cygnus']);

      // Clicking Vela's item row selects Vela and collapses it (expandOnClick defaults to true).
      view.click('tree-click-item-vela');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['vela']);
      expect(controller.call((api) => api.isExpanded('vela'))).toBe(false);

      // Clicking disabled branch Offline Relay does nothing.
      view.click('tree-click-item-offline');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['vela']);
      expect(controller.call((api) => api.isExpanded('offline'))).toBe(false);
    } finally {
      view.dispose();
    }

    const noExpandCtrl = createTreeController();
    const noExpandView = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-no-expand',
        ariaLabel: 'Select-only row click',
        expandOnClick: false,
        controller: noExpandCtrl,
        nodes: DEEP_TREE,
      }),
    );
    try {
      noExpandView.click('tree-no-expand-item-orion');
      expect(noExpandCtrl.call((api) => api.getSelectedKeys())).toEqual(['orion']);
      expect(noExpandCtrl.call((api) => api.isExpanded('orion'))).toBe(false);
    } finally {
      noExpandView.dispose();
    }
  });

  test('supports typeahead, single and multiple selection, controlled props, readOnly, disabled, and empty states', () => {
    const typeCtrl = createTreeController();
    const typeView = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-type',
        ariaLabel: 'Typeahead tree',
        defaultExpandedKeys: ['orion'],
        defaultSelectedKeys: ['orion'],
        controller: typeCtrl,
        nodes: DEEP_TREE,
      }),
    );
    try {
      typeView.focus('tree-type-item-orion');
      typeView.pressKey('c');
      expect(typeView.focusedId()).toBe('tree-type-item-carina');
      // Continuing prefix 'cy' jumps to Cygnus Dock without mutating selection.
      typeCtrl.call((api) => api.resetTypeahead());
      typeView.pressKey('c');
      typeView.pressKey('y');
      expect(typeView.focusedId()).toBe('tree-type-item-cygnus');
      expect(typeCtrl.call((api) => api.getSelectedKeys())).toEqual(['orion']);

      // Enter commits Cygnus Dock.
      typeView.pressKey('Enter');
      expect(typeCtrl.call((api) => api.getSelectedKeys())).toEqual(['cygnus']);

      // Space toggles in multiple mode; in single mode Space selects focused node.
      typeView.pressKey('End');
      expect(typeView.focusedId()).toBe('tree-type-item-summary');
      typeView.pressKey('Space');
      expect(typeCtrl.call((api) => api.getSelectedKeys())).toEqual(['summary']);
    } finally {
      typeView.dispose();
    }

    let controlledSelected: readonly string[] = ['orion'];
    let controlledExpanded: readonly string[] = ['orion'];
    const multiCtrl = createTreeController();
    const multiView = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-multi',
        ariaLabel: 'Controlled multi tree',
        selectionMode: 'multiple',
        maxSelected: 2,
        selectedKeys: controlledSelected,
        expandedKeys: controlledExpanded,
        onSelectedKeysChange: (next) => {
          controlledSelected = next;
        },
        onExpandedKeysChange: (next) => {
          controlledExpanded = next;
        },
        controller: multiCtrl,
        nodes: DEEP_TREE,
      }),
    );
    try {
      multiView.click('tree-multi-item-cygnus');
      multiView.rerender();
      expect(controlledSelected).toEqual(['orion', 'cygnus']);
      expect(
        collectNodeText(
          findNodesBySlot(multiView.root(), 'tree-ancestryDetail')[0] as InspectableNode,
        ).join(''),
      ).toContain('2 selected');

      // Third selection blocked by maxSelected=2.
      multiView.click('tree-multi-item-summary');
      multiView.rerender();
      expect(controlledSelected).toEqual(['orion', 'cygnus']);

      multiCtrl.call((api) => api.expandAll());
      multiView.rerender();
      expect(controlledExpanded).toContain('vela');
      expect(controlledExpanded).not.toContain('offline');

      multiCtrl.call((api) => api.collapseAll());
      multiView.rerender();
      expect(controlledExpanded).toEqual([]);
    } finally {
      multiView.dispose();
    }

    const roCtrl = createTreeController();
    const roView = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-ro',
        ariaLabel: 'Read-only tree',
        readOnly: true,
        defaultExpandedKeys: ['orion'],
        defaultSelectedKeys: ['orion'],
        controller: roCtrl,
        nodes: DEEP_TREE,
      }),
    );
    try {
      roView.focus('tree-ro-item-orion');
      roView.pressKey('ArrowDown');
      expect(roView.focusedId()).toBe('tree-ro-item-carina');
      roView.pressKey('Enter');
      roView.click('tree-ro-item-cygnus');
      expect(roCtrl.call((api) => api.getSelectedKeys())).toEqual(['orion']);
    } finally {
      roView.dispose();
    }

    const disView = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-dis',
        ariaLabel: 'Disabled tree',
        disabled: true,
        showAncestry: false,
        nodes: DEEP_TREE,
      }),
    );
    try {
      expect(findNodesBySlot(disView.root(), 'tree-ancestryBar').length).toBe(0);
      expect(disView.tabStops().length).toBe(0);
      expect(tabStopInfoOf(requireNode(disView.root(), 'tree-dis-item-orion'))).toEqual({
        tabIndex: -1,
        tabStop: false,
      });
    } finally {
      disView.dispose();
    }

    const emptyView = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-empty',
        ariaLabel: 'Empty tree',
        nodes: [],
        emptyLabel: 'No hierarchy entries available.',
      }),
    );
    try {
      expect(findNodesByRole(emptyView.root(), ['status']).length).toBe(1);
      expect(collectNodeText(emptyView.root()).join(' ')).toContain(
        'No hierarchy entries available.',
      );
    } finally {
      emptyView.dispose();
    }
  });

  test('resolves neutral skin tokens for selected edgeRule, active plate, focused inset ring, and reserved chevron width', () => {
    const tokens = resolveKitTokens();
    const ancestryBar = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tree',
      part: 'ancestryBar',
    });
    const selectedOnly = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tree',
      part: 'item',
      states: ['selected'],
    });
    const activeFocused = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tree',
      part: 'item',
      states: ['active', 'focused'],
    });
    const selectedFocused = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tree',
      part: 'item',
      states: ['selected', 'focused'],
    });
    const branchChevron = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tree',
      part: 'chevron',
      variant: 'branch',
    });
    const leafChevron = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tree',
      part: 'chevron',
      variant: 'leaf',
    });

    expect(ancestryBar.bg).toBe(tokens.colors.plate);
    expect(selectedOnly.edgeRules?.left?.width).toBe(tokens.stroke.strong);
    expect(selectedOnly.edgeRules?.left?.color).toBe(tokens.colors.accent);
    expect(activeFocused.bg).toBe(tokens.colors.plate);
    expect(activeFocused.focusRing?.frameColor).toBe(tokens.colors.focusRing);
    expect(activeFocused.focusRing?.inset).toBe(tokens.space.s0);
    expect(selectedFocused.focusRing?.inset).toBe(tokens.stroke.strong);
    expect(branchChevron.width).toBe(tokens.density.regular.indicator);
    expect(leafChevron.width).toBe(branchChevron.width);

    const view = mountKit((ctx) =>
      renderTree(ctx, {
        id: 'tree-skin-meta',
        ariaLabel: 'Meta check',
        defaultSelectedKeys: ['orion'],
        nodes: DEEP_TREE,
      }),
    );
    try {
      const orionMeta = getPartMeta(requireNode(view.root(), 'tree-skin-meta-item-orion'));
      expect(orionMeta?.skinStates).toContain('selected');
    } finally {
      view.dispose();
    }
  });

  test('renders every scene in TREE_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    expect(TREE_CATALOGUE_ENTRY.id).toBe('tree');
    expect(TREE_CATALOGUE_ENTRY.title).toBe('Tree');
    expect(TREE_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(TREE_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of TREE_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
