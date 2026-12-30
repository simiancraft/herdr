import { describe, expect, test } from 'bun:test';
import {
  type CheckedValue,
  createToggle,
  formatAriaChecked,
  initialToggleState,
  syncToggleState,
  type ToggleBehaviorOptions,
  type ToggleStateSlice,
} from '../../../../src/lib/simian-herdr-ui/behaviors/toggle.ts';
import type { KitKeyEvent } from '../../../../src/lib/simian-herdr-ui/define-primitive.ts';
import { createStore } from '../../../../src/lib/simian-herdr-ui/store.ts';

function makeToggleHarness<C extends CheckedValue>(initialOpts: ToggleBehaviorOptions<C>) {
  let opts = initialOpts;
  const store = createStore<ToggleStateSlice<C>>(initialToggleState<C>(opts, false as C));
  const behavior = createToggle<C, ToggleBehaviorOptions<C>, ToggleStateSlice<C>>({
    store,
    options: () => opts,
    isControlled: (key) => key === 'checked' && opts.checked !== undefined,
  });
  return {
    store,
    behavior,
    setOptions: (next: ToggleBehaviorOptions<C>) => {
      opts = next;
      store.set(syncToggleState<C>(next));
    },
  };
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

describe('behaviors/toggle', () => {
  test('toggles uncontrolled boolean state, supports cancel(), reset(), and Space key', () => {
    let cancelNext = false;
    const h = makeToggleHarness<boolean>({
      defaultChecked: false,
      onCheckedChange: (_val, details) => {
        if (cancelNext) details.cancel();
      },
    });

    expect(h.behavior.isChecked()).toBe(false);
    expect(formatAriaChecked(h.behavior.getChecked())).toBe('false');

    expect(h.behavior.handleKeyDown(fakeKey('Space'))).toBe(true);
    expect(h.behavior.isChecked()).toBe(true);
    expect(formatAriaChecked(h.behavior.getChecked())).toBe('true');

    expect(h.behavior.handleKeyDown(fakeKey('Enter'))).toBe(false);
    expect(h.behavior.isChecked()).toBe(true);

    cancelNext = true;
    expect(h.behavior.toggle()).toBe(false);
    expect(h.behavior.isChecked()).toBe(true);

    cancelNext = false;
    expect(h.behavior.reset()).toBe(true);
    expect(h.behavior.isChecked()).toBe(false);
  });

  test('supports indeterminate state and enforces disabled and readOnly guards', () => {
    const tri = makeToggleHarness<CheckedValue>({
      defaultChecked: 'indeterminate',
    });
    expect(tri.behavior.isIndeterminate()).toBe(true);
    expect(formatAriaChecked(tri.behavior.getChecked())).toBe('mixed');
    expect(tri.behavior.toggle()).toBe(true);
    expect(tri.behavior.getChecked()).toBe(true);

    tri.setOptions({ readOnly: true });
    expect(tri.behavior.toggle()).toBe(false);
    expect(tri.behavior.setChecked(false)).toBe(false);

    tri.setOptions({ disabled: true });
    expect(tri.behavior.toggle()).toBe(false);
  });
});
