import { describe, expect, test } from 'bun:test';
import {
  createRovingFocus,
  resolveRovingStopKey,
  stepRovingIndex,
} from '../../../../src/lib/simian-herdr-ui/behaviors/roving-focus.ts';
import type {
  BaseSlotProps,
  KitKeyEvent,
} from '../../../../src/lib/simian-herdr-ui/define-primitive.ts';
import { createStore } from '../../../../src/lib/simian-herdr-ui/store.ts';

interface SampleItemProps extends BaseSlotProps {
  readonly disabled?: boolean | undefined;
  readonly selected?: boolean | undefined;
}

function fakeKey(key: string): KitKeyEvent {
  let stopped = false;
  return {
    key,
    keystroke: key.toLowerCase(),
    isHeld: false,
    modifiers: { shift: false, control: false, alt: false, platform: false },
    stopPropagation: () => {
      stopped = true;
    },
    isPropagationStopped: () => stopped,
  };
}

describe('behaviors/roving-focus', () => {
  test('stepRovingIndex and resolveRovingStopKey handle looping, clamping, and preferred fallback', () => {
    expect(stepRovingIndex(0, -1, 3, true)).toBe(2);
    expect(stepRovingIndex(0, -1, 3, false)).toBe(0);
    expect(stepRovingIndex(2, 1, 3, true)).toBe(0);
    expect(stepRovingIndex(2, 1, 3, false)).toBe(2);
    expect(stepRovingIndex(1, 'first', 3, false)).toBe(0);
    expect(stepRovingIndex(1, 'last', 3, false)).toBe(2);

    const stop = resolveRovingStopKey(
      [
        { key: 'a', props: {}, disabled: false, focusable: true, preferred: false },
        { key: 'b', props: {}, disabled: false, focusable: true, preferred: true },
      ],
      null,
    );
    expect(stop).toBe('b');
  });

  test('navigates horizontal and vertical groups, skips disabled items, and recovers when active stop becomes disabled', () => {
    let items: Array<{ key: string; props: SampleItemProps }> = [
      { key: 'one', props: {} },
      { key: 'two', props: { disabled: true } },
      { key: 'three', props: { selected: true } },
    ];
    const store = createStore<{ focusedKey: string | null }>({ focusedKey: null });
    const requested: string[] = [];

    const roving = createRovingFocus<object, { focusedKey: string | null }, SampleItemProps>(
      {
        store,
        partsOf: () =>
          items.map((entry, idx) => ({
            slot: 'tab',
            key: entry.key,
            props: entry.props,
            order: idx,
          })),
        onDestroy: () => {},
      },
      {
        slot: 'tab',
        stateKey: 'focusedKey',
        orientation: () => 'horizontal',
        loop: () => true,
        disabled: (item) => item.props.disabled === true,
        preferred: (item) => item.props.selected === true,
      },
    );
    roving.onFocusRequest((k) => requested.push(k));

    expect(roving.tabIndexFor(store.get(), 'one')).toBe(-1);
    expect(roving.tabIndexFor(store.get(), 'three')).toBe(0);

    const wrapRight = roving.handleKeyDown('three', fakeKey('ArrowRight'));
    expect(wrapRight?.key).toBe('one');
    expect(store.get().focusedKey).toBe('one');

    const skipDisabledRight = roving.handleKeyDown('one', fakeKey('ArrowRight'));
    expect(skipDisabledRight?.key).toBe('three');

    const homeMove = roving.handleKeyDown('three', fakeKey('Home'));
    expect(homeMove?.key).toBe('one');

    const endMove = roving.handleKeyDown('one', fakeKey('End'));
    expect(endMove?.key).toBe('three');
    expect(requested).toEqual(['one', 'three', 'one', 'three']);

    items = [
      { key: 'one', props: {} },
      { key: 'two', props: { disabled: true } },
      { key: 'three', props: { disabled: true } },
    ];
    expect(roving.reconcile()).toBe('one');
    expect(store.get().focusedKey).toBe('one');
  });
});
