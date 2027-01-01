import { describe, expect, test } from 'bun:test';
import { computeVirtualWindow } from '../../../../src/lib/simian-herdr-ui/behaviors/virtualizer.ts';
import {
  extractItemMeta,
  findEnabled,
  indexKeys,
  pickHighlight,
  stepPage,
} from '../../../../src/lib/simian-herdr-ui/components/virtual-list/item-keys.ts';

const itemKeys = ['a', 'b', 'c', 'd', 'e', 'f'];
const disabled = new Set(['a', 'd']);
const list = { itemKeys, disabledKeySet: disabled, viewportHeight: 40 };
const metrics = computeVirtualWindow({
  count: itemKeys.length,
  itemSizes: 20,
  scrollTop: 0,
  viewportHeight: 40,
});

describe('item keys of a virtual list', () => {
  test('an item gives its own key and whether it is disabled, or its place as the key', () => {
    expect(
      extractItemMeta([{ key: 'a' }, { key: 'b', disabled: true }], undefined, undefined),
    ).toEqual({ itemKeys: ['a', 'b'], disabledKeys: ['b'] });
    expect(extractItemMeta(['x', 'y'], undefined, undefined)).toEqual({
      itemKeys: ['0', '1'],
      disabledKeys: [],
    });
    expect(
      extractItemMeta(
        ['x', 'y'],
        (item, index) => `${item}-${index}`,
        (item) => item === 'y',
      ),
    ).toEqual({ itemKeys: ['x-0', 'y-1'], disabledKeys: ['y-1'] });
  });

  test('the same list is read only once', () => {
    const items = [{ key: 'a' }];
    expect(extractItemMeta(items, undefined, undefined)).toBe(
      extractItemMeta(items, undefined, undefined),
    );
    expect(indexKeys(itemKeys)).toBe(indexKeys(itemKeys));
    expect(indexKeys(itemKeys).get('c')).toBe(2);
  });

  test('the highlight is the wished key, then the selected one, then the first that is enabled', () => {
    const places = indexKeys(itemKeys);
    expect(pickHighlight(itemKeys, places, disabled, 'c', 'b')).toBe('c');
    expect(pickHighlight(itemKeys, places, disabled, 'd', 'b')).toBe('b');
    expect(pickHighlight(itemKeys, places, disabled, undefined, 'a')).toBe('b');
    expect(pickHighlight(itemKeys, places, disabled, null, 'b')).toBeNull();
  });

  test('a step passes over disabled items and ends at the end of the list', () => {
    expect(findEnabled(list, 3, 1)).toBe(4);
    expect(findEnabled(list, 3, -1)).toBe(2);
    expect(findEnabled(list, 0, -1)).toBe(-1);
    expect(findEnabled(list, 6, 1)).toBe(-1);
  });

  test('a page step goes one height of the list, and never the wrong way', () => {
    expect(stepPage(list, metrics, 2, 1)).toBe(4);
    expect(stepPage(list, metrics, 4, -1)).toBe(2);
    expect(stepPage(list, metrics, 5, 1)).toBe(5);
    expect(stepPage(list, metrics, 1, -1)).toBe(1);
    expect(stepPage(list, metrics, -1, 1)).toBe(2);
  });
});
