import { describe, expect, test } from 'bun:test';
import {
  clampNumericValue,
  clampTextSelection,
  createTextEntry,
  formatNumericValue,
  initialTextEntryState,
  parseNumericDraft,
  stepNumericValue,
  syncTextEntryState,
  type TextEntryChangeReason,
  type TextEntryConfig,
  type TextEntryOptions,
  type TextEntryStateSlice,
} from '../../../../src/lib/simian-herdr-ui/behaviors/text-entry.ts';
import type { KitKeyEvent } from '../../../../src/lib/simian-herdr-ui/define-primitive.ts';
import { createStore } from '../../../../src/lib/simian-herdr-ui/store.ts';

function makeTextHarness(initialOpts: TextEntryOptions, config?: TextEntryConfig) {
  let opts = initialOpts;
  const store = createStore<TextEntryStateSlice>(initialTextEntryState(opts));
  const behavior = createTextEntry<TextEntryOptions, TextEntryStateSlice>(
    {
      store,
      options: () => opts,
      isControlled: (key) => key === 'value' && opts.value !== undefined,
    },
    config,
  );
  return {
    store,
    behavior,
    setOptions: (next: TextEntryOptions) => {
      opts = next;
      store.set(syncTextEntryState(next, store.get()));
    },
  };
}

function fakeKey(
  key: string,
  extra?: {
    keyChar?: string;
    shift?: boolean;
    control?: boolean;
    platform?: boolean;
  },
): KitKeyEvent {
  let stopped = false;
  return {
    key,
    keystroke: key.toLowerCase(),
    keyChar: extra?.keyChar,
    isHeld: false,
    modifiers: {
      shift: extra?.shift === true,
      control: extra?.control === true,
      alt: false,
      platform: extra?.platform === true,
    },
    stopPropagation: () => {
      stopped = true;
    },
    isPropagationStopped: () => stopped,
  };
}

describe('behaviors/text-entry', () => {
  test('manages uncontrolled and controlled text, selection ranges, keystroke editing, Escape clear, and Enter submit', () => {
    const reasons: `${TextEntryChangeReason}:${string}`[] = [];
    const submitted: string[] = [];
    let cancelNext = false;

    const h = makeTextHarness(
      {
        defaultValue: 'simian',
        maxLength: 10,
        onValueChange: (_val, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          reasons.push(`${details.reason}:${details.source}`);
        },
        onSubmit: (val) => {
          submitted.push(val);
        },
      },
      { clearOnEscape: true },
    );

    expect(h.behavior.getValue()).toBe('simian');
    expect(h.behavior.getSelection()).toEqual([6, 6]);
    expect(clampTextSelection(6, [9, -2])).toEqual([0, 6]);

    h.behavior.handleKeyDown(fakeKey('!', { keyChar: '!' }));
    expect(h.behavior.getValue()).toBe('simian!');

    h.behavior.handleKeyDown(fakeKey('Backspace'));
    expect(h.behavior.getValue()).toBe('simian');

    h.behavior.handleKeyDown(fakeKey('Home'));
    expect(h.behavior.getSelection()).toEqual([0, 0]);
    h.behavior.handleKeyDown(fakeKey('Delete'));
    expect(h.behavior.getValue()).toBe('imian');

    h.behavior.handleKeyDown(fakeKey('a', { control: true }));
    expect(h.behavior.getSelection()).toEqual([0, 5]);
    expect(h.behavior.selectAll()).toEqual([0, 5]);

    h.behavior.insertText('12345678901234');
    expect(h.behavior.getValue()).toBe('1234567890');

    h.behavior.handleKeyDown(fakeKey('Enter'));
    expect(submitted).toEqual(['1234567890']);

    cancelNext = true;
    expect(h.behavior.clear()).toBe(false);
    expect(h.behavior.getValue()).toBe('1234567890');
    cancelNext = false;

    h.behavior.handleKeyDown(fakeKey('Escape'));
    expect(h.behavior.getValue()).toBe('');

    expect(h.behavior.reset()).toBe(true);
    expect(h.behavior.getValue()).toBe('simian');
    expect(reasons.length).toBeGreaterThanOrEqual(5);
  });

  test('supports multiline Enter insertion, Ctrl+Enter submit, and disabled/readOnly guards', () => {
    const submitted: string[] = [];
    const h = makeTextHarness(
      {
        defaultValue: 'first',
        onSubmit: (val) => submitted.push(val),
      },
      { multiline: true },
    );

    h.behavior.handleKeyDown(fakeKey('Enter'));
    h.behavior.insertText('second', 'keyboard');
    expect(h.behavior.getValue()).toBe('first\nsecond');

    h.behavior.handleKeyDown(fakeKey('Enter', { control: true }));
    expect(submitted).toEqual(['first\nsecond']);

    h.setOptions({ readOnly: true });
    expect(h.behavior.isUnavailable()).toBe(true);
    expect(h.behavior.setValue('blocked')).toBe(false);
    expect(h.behavior.handleKeyDown(fakeKey('ArrowLeft'))).toBe(true);
    expect(h.behavior.handleKeyDown(fakeKey('Backspace'))).toBe(false);

    h.setOptions({ disabled: true });
    h.behavior.setFocused(true);
    expect(h.store.get().focused).toBe(false);
    expect(h.behavior.submit()).toBe(false);
  });

  test('clamps, steps, parses, and formats numeric values cleanly', () => {
    expect(clampNumericValue(15, { min: 0, max: 10 })).toBe(10);
    expect(clampNumericValue(-5, { min: 0, max: 10 })).toBe(0);
    expect(stepNumericValue(0.1, 2, { min: 0, max: 1, step: 0.1 })).toBe(0.3);
    expect(stepNumericValue(null, 1, { min: 10, max: 50, step: 5 })).toBe(10);
    expect(parseNumericDraft('  ')).toEqual({ kind: 'empty' });
    expect(parseNumericDraft('-42.5')).toEqual({ kind: 'valid', value: -42.5 });
    expect(parseNumericDraft('12px')).toEqual({ kind: 'invalid' });
    expect(formatNumericValue(3.5, 2)).toBe('3.50');
    expect(formatNumericValue(null)).toBe('');
  });
});
