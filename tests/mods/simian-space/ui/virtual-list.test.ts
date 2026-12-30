import { afterEach, describe, expect, test } from 'bun:test';
import {
  collectText,
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  measureRender,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';

await installKitStandin();

interface TestElement extends RecordedNode {
  id: (name: string) => TestElement;
  child: (value: unknown) => TestElement;
}

function makeDiv(): TestElement {
  return createNode('div') as unknown as TestElement;
}

const { virtualList } = await importMod<{
  virtualList: (options: Record<string, unknown>) => RecordedNode;
}>('ui/virtual-list.ts');

function hasMethod(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

describe('virtualList primitive', () => {
  afterEach(() => {
    resetHerdrMock();
  });

  test('pairs v_virtual_list with a name-matched vertical Scrollbar and tracks handle', () => {
    const handle = {
      offset: () => ({ x: 0, y: 0 }),
      content_size: () => ({ width: 320, height: 132 }),
      viewport_size: () => ({ width: 320, height: 220 }),
      scroll_to_item: () => {},
      scroll_to_bottom: () => {},
      release: () => true,
    };
    const items = [
      { id: 'alpha', label: 'Alpha row' },
      { id: 'beta', label: 'Beta row' },
      { id: 'gamma', label: 'Gamma row' },
    ];

    const viewport = virtualList({
      id: 'items-list',
      viewportId: 'items-viewport',
      items,
      itemExtent: 44,
      height: 220,
      handle,
      gap: 4,
      padding: { x: 12, y: 8 },
      getKey: (item: { id: string }) => item.id,
      renderItem: (item: { id: string; label: string }, index: number) =>
        makeDiv().id(`row-${item.id}`).child(`${index}:${item.label}`),
    });

    expect(viewport.kind).toBe('v_flex');
    expect(viewport.idName).toBe('items-viewport');
    expect(hasMethod(viewport, 'relative')).toBe(true);
    expect(lastCallArg(viewport, 'h')).toBe(220);
    expect(lastCallArg(viewport, 'px')).toBe(12);
    expect(lastCallArg(viewport, 'py')).toBe(8);

    const listNode = findById(viewport, 'items-list');
    expect(listNode).not.toBeNull();
    expect(listNode?.kind).toBe('v_virtual_list');
    expect(listNode?.itemKeys).toEqual(['alpha', 'beta', 'gamma']);
    expect(lastCallArg(listNode as RecordedNode, 'gap')).toBe(4);
    expect(lastCallArg(listNode as RecordedNode, 'track_scroll')).toBe(handle);
    expect(collectText(listNode as RecordedNode)).toEqual([
      '0:Alpha row',
      '1:Beta row',
      '2:Gamma row',
    ]);

    const scrollbarNode = viewport.childNodes.find((child) => child.kind === 'Scrollbar');
    expect(scrollbarNode).toBeDefined();
    expect(scrollbarNode?.srcPath).toBe('items-list');
    expect(scrollbarNode?.isAbsolute).toBe(true);
    expect(hasMethod(scrollbarNode as RecordedNode, 'inset_0')).toBe(true);
  });

  test('respects virtual viewport windowing with both uniform itemExtent and variable itemSizes', () => {
    const manyItems = Array.from({ length: 40 }, (_, i) => ({
      id: `item-${i}`,
      label: `Row ${i}`,
    }));

    const uniform = measureRender(
      () =>
        virtualList({
          id: 'uniform-list',
          items: manyItems,
          itemExtent: 50,
          fill: true,
          getKey: (item: { id: string }) => item.id,
          renderItem: (item: { label: string }) => makeDiv().child(item.label),
        }),
      { virtualViewport: { height: 150, overscan: 2 } },
    );

    expect(hasMethod(uniform.result, 'flex_1')).toBe(true);
    expect(lastCallArg(uniform.result, 'min_h')).toBe(0);
    const uniformList = findById(uniform.result, 'uniform-list');
    // 150px / 50px = 3 visible + 2 overscan = 5 rendered items
    expect(uniformList?.itemKeys).toEqual(['item-0', 'item-1', 'item-2', 'item-3', 'item-4']);
    expect(uniformList?.childNodes.length).toBe(5);

    const variableSizes = manyItems.map((_, i) => (i % 2 === 0 ? 40 : 80));
    const variable = measureRender(
      () =>
        virtualList({
          id: 'variable-list',
          items: manyItems,
          itemSizes: variableSizes,
          height: 160,
          renderItem: (item: { label: string }, index: number) =>
            makeDiv().child(`${index}:${item.label}`),
        }),
      { virtualViewport: { height: 160, overscan: 1 } },
    );

    const variableList = findById(variable.result, 'variable-list');
    // 40 + 80 + 40 = 160 (3 visible) + 1 overscan = 4 rendered items, default string indices as keys
    expect(variableList?.itemKeys).toEqual(['0', '1', '2', '3']);
    expect(variableList?.childNodes.length).toBe(4);
  });

  test('stops propagation on item click, supports custom scrollbarId, hidden scrollbar, and emptyZone', () => {
    const clicked: string[] = [];
    let stopped = 0;
    const cx = {
      ...makeFakeContext(),
      stop_propagation: () => {
        stopped += 1;
      },
    };

    const viewport = virtualList({
      id: 'click-list',
      scrollbarId: 'custom-bar',
      items: [{ id: 'k1' }],
      itemExtent: 36,
      height: 120,
      getKey: (item: { id: string }) => item.id,
      onItemClick: (key: string) => clicked.push(key),
      renderItem: (item: { id: string }) => makeDiv().child(item.id),
    });

    const listNode = findById(viewport, 'click-list');
    listNode?.onItemClick?.('k1', cx);
    expect(stopped).toBe(1);
    expect(clicked).toEqual(['k1']);

    const customBar = viewport.childNodes.find((child) => child.kind === 'Scrollbar');
    expect(customBar?.srcPath).toBe('custom-bar');

    const hiddenBarViewport = virtualList({
      id: 'no-bar-list',
      scrollbar: 'hidden',
      items: [{ id: 'k1' }],
      itemExtent: 36,
      height: 120,
      renderItem: (item: { id: string }) => makeDiv().child(item.id),
    });
    expect(hiddenBarViewport.childNodes.some((child) => child.kind === 'Scrollbar')).toBe(false);

    const empty = virtualList({
      id: 'empty-list',
      items: [],
      itemExtent: 36,
      height: 120,
      emptyZone: makeDiv().id('empty-fallback').child('Nothing to show'),
      renderItem: (item: { id: string }) => makeDiv().child(item.id),
    });
    expect(empty.idName).toBe('empty-fallback');
    expect(collectText(empty)).toEqual(['Nothing to show']);
  });
});
