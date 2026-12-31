import { describe, expect, test } from 'bun:test';
import {
  createPopup,
  initialPopupState,
  type PopupBehaviorConfig,
  type PopupBehaviorOptions,
  type PopupChangeReason,
  type PopupStateSlice,
  syncPopupState,
} from '../../../../src/lib/simian-herdr-ui/behaviors/popup.ts';
import type { KitKeyEvent } from '../../../../src/lib/simian-herdr-ui/define-primitive.ts';
import { createStore } from '../../../../src/lib/simian-herdr-ui/store.ts';

function makePopupHarness(initialOpts: PopupBehaviorOptions, config?: PopupBehaviorConfig) {
  let opts = initialOpts;
  const store = createStore<PopupStateSlice>(initialPopupState(opts));
  const behavior = createPopup<PopupBehaviorOptions, PopupStateSlice>(
    {
      store,
      options: () => opts,
      isControlled: (key) => key === 'open' && opts.open !== undefined,
    },
    config,
  );
  return {
    store,
    behavior,
    setOptions: (next: PopupBehaviorOptions) => {
      opts = next;
      store.set(syncPopupState(next));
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

describe('behaviors/popup', () => {
  test('opens, closes, tracks dismissal reasons, restores trigger focus on keyboard/item close, and skips focus return on outside-press', () => {
    const reasons: PopupChangeReason[] = [];
    const returnedTo: string[] = [];
    let cancelNext = false;

    const h = makePopupHarness(
      {
        defaultOpen: false,
        onOpenChange: (_open, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          reasons.push(details.reason);
        },
      },
      {
        openOnArrowKeys: true,
        onReturnFocus: (target) => returnedTo.push(target),
      },
    );

    expect(h.behavior.isOpen()).toBe(false);
    expect(h.behavior.handleTriggerKeyDown(fakeKey('ArrowDown'), 'menu-btn')).toBe(true);
    expect(h.behavior.isOpen()).toBe(true);

    cancelNext = true;
    expect(h.behavior.handleSurfaceKeyDown(fakeKey('Escape'))).toBe(false);
    expect(h.behavior.isOpen()).toBe(true);
    cancelNext = false;

    expect(h.behavior.handleSurfaceKeyDown(fakeKey('Escape'))).toBe(true);
    expect(h.behavior.isOpen()).toBe(false);
    expect(returnedTo).toEqual(['menu-btn']);

    expect(h.behavior.togglePopup('trigger-press', 'pointer', 'menu-btn')).toBe(true);
    expect(h.behavior.handleOutsidePress()).toBe(true);
    expect(h.behavior.isOpen()).toBe(false);
    // Outside press does not yank focus back to invoker.
    expect(returnedTo).toEqual(['menu-btn']);

    h.setOptions({ disabled: true });
    expect(h.behavior.openPopup()).toBe(false);
    expect(reasons).toEqual(['trigger-key', 'escape-key', 'trigger-press', 'outside-press']);
  });
});
