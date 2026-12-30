import { describe, expect, test } from 'bun:test';
import {
  createPress,
  initialPressState,
  type PressBehaviorOptions,
  type PressStateSlice,
  syncPressState,
} from '../../../../src/lib/simian-herdr-ui/behaviors/press.ts';
import type { KitKeyEvent } from '../../../../src/lib/simian-herdr-ui/define-primitive.ts';
import { createStore } from '../../../../src/lib/simian-herdr-ui/store.ts';

function makePressHarness(initialOpts: PressBehaviorOptions) {
  let opts = initialOpts;
  const store = createStore<PressStateSlice>(initialPressState(opts));
  const cleanups: Array<() => void> = [];
  const behavior = createPress({
    store,
    options: () => opts,
    onDestroy: (fn) => cleanups.push(fn),
  });
  return {
    store,
    behavior,
    updateOptions: (next: PressBehaviorOptions) => {
      opts = next;
      store.set(syncPressState(next));
    },
    destroy: () => {
      for (const fn of cleanups) fn();
    },
  };
}

function fakeKey(key: string, isHeld = false): KitKeyEvent & { stopped: boolean } {
  let stopped = false;
  return {
    key,
    keystroke: key.toLowerCase(),
    isHeld,
    modifiers: { shift: false, control: false, alt: false, platform: false },
    stopPropagation: () => {
      stopped = true;
    },
    isPropagationStopped: () => stopped,
    get stopped() {
      return stopped;
    },
  };
}

describe('behaviors/press', () => {
  test('activates synchronously on pointer press and Enter/Space keys while ignoring held key repeats', () => {
    const sources: string[] = [];
    const h = makePressHarness({
      onPress: (details) => {
        sources.push(details.source);
      },
    });

    expect(h.behavior.press({ source: 'pointer', clickCount: 1 })).toBe(true);
    expect(h.store.get().pressCount).toBe(1);

    const enterEv = fakeKey('Enter', false);
    expect(h.behavior.handleKeyDown(enterEv)).toBe(true);
    expect(enterEv.stopped).toBe(true);

    const heldSpace = fakeKey('Space', true);
    expect(h.behavior.handleKeyDown(heldSpace)).toBe(false);
    expect(heldSpace.stopped).toBe(true);

    const otherKey = fakeKey('ArrowDown', false);
    expect(h.behavior.handleKeyDown(otherKey)).toBe(false);
    expect(otherKey.stopped).toBe(false);

    expect(sources).toEqual(['pointer', 'keyboard']);
    expect(h.store.get().pressCount).toBe(2);
  });

  test('blocks activation when disabled and tracks async pending and error recovery', async () => {
    let resolveJob: (() => void) | null = null;
    let shouldFail = false;

    const h = makePressHarness({
      disabled: true,
      focusableWhenDisabled: true,
      onPress: () => {
        if (shouldFail) {
          return Promise.reject(new Error('network failed'));
        }
        return new Promise<void>((resolve) => {
          resolveJob = resolve;
        });
      },
    });

    expect(h.behavior.isUnavailable()).toBe(true);
    expect(h.behavior.press({ source: 'pointer' })).toBe(false);

    h.updateOptions({ ...h, disabled: false, onPress: h.store.get() ? undefined : undefined });
    let calls = 0;
    const asyncHarness = makePressHarness({
      onPress: () => {
        calls += 1;
        if (shouldFail) return Promise.reject(new Error('boom'));
        return new Promise<void>((resolve) => {
          resolveJob = resolve;
        });
      },
    });

    expect(asyncHarness.behavior.press({ source: 'pointer' })).toBe(true);
    expect(asyncHarness.behavior.isPending()).toBe(true);
    expect(asyncHarness.behavior.press({ source: 'pointer' })).toBe(false);
    expect(calls).toBe(1);

    (resolveJob as (() => void) | null)?.();
    await Promise.resolve();
    expect(asyncHarness.behavior.isPending()).toBe(false);

    shouldFail = true;
    asyncHarness.behavior.press({ source: 'keyboard' });
    await Promise.resolve();
    await Promise.resolve();
    expect(asyncHarness.behavior.isPending()).toBe(false);
    expect(asyncHarness.behavior.getError()).toBeInstanceOf(Error);

    asyncHarness.behavior.clearError();
    expect(asyncHarness.behavior.getError()).toBeNull();
    asyncHarness.destroy();
  });
});
