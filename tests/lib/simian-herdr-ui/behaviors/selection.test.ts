import { describe, expect, test } from 'bun:test';
import {
  createSelection,
  initialSelectionState,
  type SelectionBehaviorOptions,
  type SelectionChangeReason,
  type SelectionMode,
  type SelectionStateSlice,
  syncSelectionState,
} from '../../../../src/lib/simian-herdr-ui/behaviors/selection.ts';
import { createStore } from '../../../../src/lib/simian-herdr-ui/store.ts';

function makeSelectionHarness(initialOpts: SelectionBehaviorOptions) {
  let opts = initialOpts;
  const store = createStore<SelectionStateSlice>(initialSelectionState(opts));
  const behavior = createSelection<SelectionBehaviorOptions, SelectionStateSlice>({
    store,
    options: () => opts,
    isControlled: (key) => key === 'selectedKeys' && opts.selectedKeys !== undefined,
  });
  return {
    store,
    behavior,
    setOptions: (next: SelectionBehaviorOptions) => {
      opts = next;
      store.set(syncSelectionState(next));
    },
  };
}

describe('behaviors/selection', () => {
  test('keeps active keyboard highlight distinct from committed single and multiple selection', () => {
    const reasons: SelectionChangeReason[] = [];
    const mode: SelectionMode = 'single';
    const single = makeSelectionHarness({
      mode,
      defaultSelectedKeys: ['alpha'],
      deselectable: true,
      onSelectedKeysChange: (_keys, details) => reasons.push(details.reason),
    });

    expect(single.behavior.getPrimaryValue()).toBe('alpha');
    expect(single.behavior.getHighlightedKey()).toBe('alpha');

    single.behavior.setHighlightedKey('bravo');
    expect(single.behavior.isHighlighted('bravo')).toBe(true);
    expect(single.behavior.isSelected('alpha')).toBe(true);
    expect(single.behavior.isSelected('bravo')).toBe(false);

    single.behavior.selectKey('bravo', { reason: 'item-key' });
    expect(single.behavior.getPrimaryValue()).toBe('bravo');

    single.behavior.toggleKey('bravo', { reason: 'item-press' });
    expect(single.behavior.getSelectedKeys()).toEqual([]);

    const multi = makeSelectionHarness({
      mode: 'multiple',
      maxSelected: 2,
      defaultSelectedKeys: ['a'],
    });
    expect(multi.behavior.toggleKey('b')).toBe(true);
    expect(multi.behavior.toggleKey('c')).toBe(false);
    expect(multi.behavior.getSelectedKeys()).toEqual(['a', 'b']);

    expect(multi.behavior.selectAll(['a', 'b', 'c'])).toBe(false);
    expect(multi.behavior.clearSelection()).toBe(true);
    expect(multi.behavior.getSelectedKeys()).toEqual([]);

    multi.setOptions({ mode: 'multiple', readOnly: true });
    expect(multi.behavior.selectKey('a')).toBe(false);
    expect(reasons).toEqual(['item-key', 'item-press']);
  });
});
