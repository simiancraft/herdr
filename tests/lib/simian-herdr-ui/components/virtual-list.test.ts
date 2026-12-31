import { describe, expect, test } from 'bun:test';
import type { VirtualListScrollHandle } from 'gpui-base';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { VIRTUAL_LIST_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/virtual-list/scene.ts'
);
const { createVirtualListController, renderVirtualList, virtualListPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/virtual-list/virtual-list.ts'
);
type VirtualListItem =
  import('../../../../src/lib/simian-herdr-ui/components/virtual-list/virtual-list.ts').VirtualListItem;
type VirtualListRowRenderState =
  import('../../../../src/lib/simian-herdr-ui/components/virtual-list/virtual-list.ts').VirtualListRowRenderState;
type VirtualListScrollReason =
  import('../../../../src/lib/simian-herdr-ui/components/virtual-list/virtual-list.ts').VirtualListScrollReason;
type VirtualListSelectionMode =
  import('../../../../src/lib/simian-herdr-ui/components/virtual-list/virtual-list.ts').VirtualListSelectionMode;
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  readLastCallArg,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

interface StandinVirtualListNode {
  readonly kind: string;
  readonly idName: string | null;
  readonly itemKeys: readonly string[];
  readonly onItemClick: ((key: string, cx: unknown) => void) | null;
  readonly calls: readonly { readonly method: string; readonly args: readonly unknown[] }[];
}

function makeItems(
  count: number,
  disabledIndices: ReadonlySet<number> = new Set(),
): VirtualListItem[] {
  const out: VirtualListItem[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push({
      key: `row-${String(i).padStart(5, '0')}`,
      title: `Entry ${i + 1}`,
      meta: `#${i + 1}`,
      glyph: '●',
      disabled: disabledIndices.has(i),
    });
  }
  return out;
}

describe('components/virtual-list', () => {
  test('mounts at most 60 row nodes for a 10,000-item list with zero per-row click handlers and passes listbox pattern check', () => {
    const items = makeItems(10_000);
    const view = mountKit((ctx) =>
      renderVirtualList(ctx, {
        id: 'vl-large',
        ariaLabel: 'Large telemetry list',
        headerLabel: 'Telemetry',
        showHeader: true,
        items,
        itemExtent: 36,
        viewportHeight: 240,
        defaultSelectedKeys: ['row-00001'],
        defaultHighlightedKey: 'row-00002',
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const rows = findNodesBySlot(root, 'virtual-list-row');
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.length).toBeLessThanOrEqual(60);

      for (const row of rows) {
        expect(row.onClick).toBeNull();
      }

      const listNode = findNodeById(
        root,
        'vl-large-list',
      ) as unknown as StandinVirtualListNode | null;
      expect(listNode).not.toBeNull();
      expect(listNode?.kind).toBe('v_virtual_list');
      expect(listNode?.onItemClick).toBeFunction();

      const scrollbar = findAllNodes(root).find((node) => node.kind === 'Scrollbar');
      expect(scrollbar).not.toBeUndefined();

      const header = findNodeById(root, 'vl-large-header');
      expect(header).not.toBeNull();
      if (header !== null) {
        const text = collectNodeText(header).join(' ');
        expect(text).toContain('Telemetry');
        expect(text).toContain('row 3/10000');
        expect(text).toContain('1 selected');
      }

      checkPattern(view, 'listbox');
      expect(virtualListPrimitive.definitionName).toBe('virtual-list');
    } finally {
      view.dispose();
    }
  });

  test('dispatches list-level on_item_click and on_item_secondary_click across single, multiple, and none selection modes', () => {
    const items = makeItems(20);
    const clicked: Array<{ key: string; index: number }> = [];
    const secondaryClicked: Array<{ key: string; index: number }> = [];
    const selectionHistory: Array<readonly string[]> = [];
    const controller = createVirtualListController();

    const multiMode: VirtualListSelectionMode = 'multiple';
    const view = mountKit((ctx) =>
      renderVirtualList(ctx, {
        id: 'vl-click',
        ariaLabel: 'Clickable list',
        items,
        itemExtent: 36,
        viewportHeight: 200,
        selectionMode: multiMode,
        controller,
        onItemClick: (key, index) => clicked.push({ key, index }),
        onItemSecondaryClick: (key, index) => secondaryClicked.push({ key, index }),
        onSelectedKeysChange: (keys) => selectionHistory.push(keys),
      }),
    );

    try {
      const vp = findNodeById(view.root(), 'vl-click-viewport');
      expect(vp !== null && attrOfNode(vp, 'aria-multiselectable')).toBe('true');

      const listNode = findNodeById(
        view.root(),
        'vl-click-list',
      ) as unknown as StandinVirtualListNode | null;
      expect(listNode?.onItemClick).toBeFunction();

      const cx = makeFakeContext();
      listNode?.onItemClick?.('row-00002', cx);
      view.rerender();
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['row-00002']);
      const row2 = findNodeById(view.root(), 'vl-click-row-row-00002');
      expect(row2 !== null && attrOfNode(row2, 'aria-selected')).toBe('true');

      listNode?.onItemClick?.('row-00005', cx);
      view.rerender();
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['row-00002', 'row-00005']);

      listNode?.onItemClick?.('row-00002', cx);
      view.rerender();
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['row-00005']);

      const secondaryHandler = readLastCallArg(
        findNodeById(view.root(), 'vl-click-list') as NonNullable<ReturnType<typeof findNodeById>>,
        'on_item_secondary_click',
      ) as ((key: string, ev: unknown, cxArg: unknown) => void) | undefined;
      expect(secondaryHandler).toBeFunction();
      secondaryHandler?.('row-00004', { button: 'right' }, cx);
      view.rerender();

      expect(clicked).toEqual([
        { key: 'row-00002', index: 2 },
        { key: 'row-00005', index: 5 },
        { key: 'row-00002', index: 2 },
      ]);
      expect(secondaryClicked).toEqual([{ key: 'row-00004', index: 4 }]);
      expect(selectionHistory).toEqual([['row-00002'], ['row-00002', 'row-00005'], ['row-00005']]);

      controller.call((api) => api.selectAll());
      view.rerender();
      expect(controller.call((api) => api.getSelectedKeys())?.length).toBe(20);

      controller.call((api) => api.clearSelection());
      view.rerender();
      expect(controller.call((api) => api.getSelectedKeys())).toEqual([]);
    } finally {
      view.dispose();
    }

    const noneMode: VirtualListSelectionMode = 'none';
    const noneClicked: string[] = [];
    const noneController = createVirtualListController();
    const noneView = mountKit((ctx) =>
      renderVirtualList(ctx, {
        id: 'vl-none',
        ariaLabel: 'Read-only selection list',
        items: makeItems(5),
        itemExtent: 36,
        selectionMode: noneMode,
        controller: noneController,
        onItemClick: (key) => noneClicked.push(key),
      }),
    );

    try {
      const listNode = findNodeById(
        noneView.root(),
        'vl-none-list',
      ) as unknown as StandinVirtualListNode | null;
      listNode?.onItemClick?.('row-00003', makeFakeContext());
      noneView.rerender();
      expect(noneClicked).toEqual(['row-00003']);
      expect(noneController.call((api) => api.getSelectedKeys())).toEqual([]);
      expect(noneController.call((api) => api.getHighlightedKey())).toBe('row-00003');
    } finally {
      noneView.dispose();
    }
  });

  test('navigates across 10,000 items via keyboard updating scrollTop, aria-activedescendant, and scrollHandle without mounting off-screen rows', () => {
    const items = makeItems(10_000);
    const scrollToCalls: Array<{ index: number; strategy: unknown }> = [];
    const scrollReasons: VirtualListScrollReason[] = [];
    const mockScrollHandle: VirtualListScrollHandle = {
      scroll_to_item: (index: number, strategy?: unknown) => {
        scrollToCalls.push({ index, strategy });
      },
    };
    const controller = createVirtualListController();

    const view = mountKit((ctx) =>
      renderVirtualList(ctx, {
        id: 'vl-nav',
        ariaLabel: 'Keyboard navigation list',
        items,
        itemExtent: 36,
        viewportHeight: 180,
        scrollHandle: mockScrollHandle,
        controller,
        onScrollTopChange: (_top, details) => scrollReasons.push(details.reason),
      }),
    );

    try {
      view.focus('vl-nav-viewport');

      const vp0 = findNodeById(view.root(), 'vl-nav-viewport');
      expect(vp0 !== null && attrOfNode(vp0, 'aria-activedescendant')).toBe('vl-nav-row-row-00000');

      view.pressKey('ArrowDown');
      const vpDown = findNodeById(view.root(), 'vl-nav-viewport');
      expect(vpDown !== null && attrOfNode(vpDown, 'aria-activedescendant')).toBe(
        'vl-nav-row-row-00001',
      );

      view.pressKey('ArrowUp');
      const vpUp = findNodeById(view.root(), 'vl-nav-viewport');
      expect(vpUp !== null && attrOfNode(vpUp, 'aria-activedescendant')).toBe(
        'vl-nav-row-row-00000',
      );

      view.pressKey('PageDown');
      const afterPageDownKey = controller.call((api) => api.getHighlightedKey());
      expect(afterPageDownKey).toBe('row-00005');
      expect(controller.call((api) => api.getScrollTop())).toBe(36);

      view.pressKey('PageUp');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('row-00000');
      expect(controller.call((api) => api.getScrollTop())).toBe(0);

      view.pressKey('End');
      const vpEnd = findNodeById(view.root(), 'vl-nav-viewport');
      expect(vpEnd !== null && attrOfNode(vpEnd, 'aria-activedescendant')).toBe(
        'vl-nav-row-row-09999',
      );
      const endScrollTop = controller.call((api) => api.getScrollTop()) ?? 0;
      expect(endScrollTop).toBe(10_000 * 36 - 180);
      expect(vpEnd !== null && attrOfNode(vpEnd, 'data-scroll-top')).toBe(String(endScrollTop));
      expect(findNodesBySlot(view.root(), 'virtual-list-row').length).toBeLessThanOrEqual(60);

      view.pressKey('Enter');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['row-09999']);

      view.pressKey('Home');
      const vpHome = findNodeById(view.root(), 'vl-nav-viewport');
      expect(vpHome !== null && attrOfNode(vpHome, 'aria-activedescendant')).toBe(
        'vl-nav-row-row-00000',
      );
      expect(controller.call((api) => api.getScrollTop())).toBe(0);

      view.pressKey('Space');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['row-00000']);

      expect(scrollToCalls.some((c) => c.index === 9999)).toBe(true);
      expect(scrollToCalls.some((c) => c.index === 0)).toBe(true);
      expect(scrollReasons.includes('keyboard-scroll')).toBe(true);
    } finally {
      view.dispose();
    }
  });

  test('supports variable row sizes (36px and 56px) and custom renderItem callbacks', () => {
    const items: VirtualListItem[] = [
      { key: 'v-0', title: 'Single line A', meta: '36px' },
      { key: 'v-1', title: 'Two line B', subtitle: 'Detailed subtitle text', meta: '56px' },
      { key: 'v-2', title: 'Single line C', meta: '36px' },
      { key: 'v-3', title: 'Two line D', subtitle: 'Second two-line item', meta: '56px' },
    ];
    const sizes = [36, 56, 36, 56] as const;
    const seenStates: VirtualListRowRenderState[] = [];
    const controller = createVirtualListController();

    const view = mountKit((ctx) =>
      renderVirtualList(ctx, {
        id: 'vl-var',
        ariaLabel: 'Variable rows',
        items,
        itemSizes: sizes,
        viewportHeight: 100,
        defaultSelectedKeys: ['v-1'],
        defaultHighlightedKey: 'v-2',
        controller,
        renderItem: (item, index, rowState) => {
          seenStates.push(rowState);
          return div()
            .id(`custom-cell-${index}`)
            .child(`${item.title} (${rowState.selected ? 'sel' : 'plain'})`);
        },
      }),
    );

    try {
      const row0 = findNodeById(view.root(), 'vl-var-row-v-0');
      const row1 = findNodeById(view.root(), 'vl-var-row-v-1');
      expect(row0 !== null && readLastCallArg(row0, 'h')).toBe(36);
      expect(row1 !== null && readLastCallArg(row1, 'h')).toBe(56);
      expect(seenStates.find((st) => st.key === 'v-1')?.selected).toBe(true);
      expect(seenStates.find((st) => st.key === 'v-2')?.highlighted).toBe(true);

      view.focus('vl-var-viewport');
      view.pressKey('End');
      const expectedTotal = 36 + 56 + 36 + 56;
      expect(controller.call((api) => api.getWindowMetrics().totalSize)).toBe(expectedTotal);
      expect(controller.call((api) => api.getScrollTop())).toBe(expectedTotal - 100);
    } finally {
      view.dispose();
    }
  });

  test('skips disabled items during keyboard navigation and ignores disabled clicks', () => {
    const items = makeItems(6, new Set([0, 2, 5]));
    const clicked: string[] = [];
    const controller = createVirtualListController();

    const view = mountKit((ctx) =>
      renderVirtualList(ctx, {
        id: 'vl-disabled-items',
        ariaLabel: 'Partially disabled list',
        items,
        itemExtent: 36,
        viewportHeight: 200,
        controller,
        onItemClick: (key) => clicked.push(key),
      }),
    );

    try {
      expect(controller.call((api) => api.getHighlightedKey())).toBe('row-00001');

      view.focus('vl-disabled-items-viewport');
      view.pressKey('ArrowDown');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('row-00003');

      view.pressKey('ArrowUp');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('row-00001');

      view.pressKey('End');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('row-00004');

      view.pressKey('Home');
      expect(controller.call((api) => api.getHighlightedKey())).toBe('row-00001');

      const listNode = findNodeById(
        view.root(),
        'vl-disabled-items-list',
      ) as unknown as StandinVirtualListNode | null;
      listNode?.onItemClick?.('row-00002', makeFakeContext());
      view.rerender();
      expect(clicked).toEqual([]);
      expect(controller.call((api) => api.getSelectedKeys())).toEqual([]);
    } finally {
      view.dispose();
    }
  });

  test('renders empty status slot and all VIRTUAL_LIST_CATALOGUE_ENTRY scenes cleanly', () => {
    const emptyView = mountKit((ctx) =>
      renderVirtualList(ctx, {
        id: 'vl-empty',
        ariaLabel: 'Empty list',
        items: [],
        itemExtent: 36,
        viewportHeight: 160,
        emptyMessage: 'Nothing to show',
      }),
    );

    try {
      const statuses = findNodesByRole(emptyView.root(), ['status']);
      expect(statuses.length).toBe(1);
      const firstStatus = statuses[0];
      expect(firstStatus !== undefined && collectNodeText(firstStatus).join(' ')).toContain(
        'Nothing to show',
      );
      const vp = findNodeById(emptyView.root(), 'vl-empty-viewport');
      expect(vp !== null && attrOfNode(vp, 'aria-activedescendant')).toBeUndefined();
      expect(findNodeById(emptyView.root(), 'vl-empty-list')).toBeNull();
    } finally {
      emptyView.dispose();
    }

    expect(VIRTUAL_LIST_CATALOGUE_ENTRY.id).toBe('virtual-list');
    expect(VIRTUAL_LIST_CATALOGUE_ENTRY.title).toBe('Virtual List');
    expect(VIRTUAL_LIST_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(VIRTUAL_LIST_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of VIRTUAL_LIST_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(findDuplicateIds(view.root())).toEqual([]);
        expect(findNodesBySlot(view.root(), 'virtual-list-row').length).toBeLessThanOrEqual(60);
      } finally {
        view.dispose();
      }
    }
  });
});
