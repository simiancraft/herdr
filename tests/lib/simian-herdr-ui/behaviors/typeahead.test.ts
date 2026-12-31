import { describe, expect, test } from 'bun:test';
import {
  createTypeahead,
  extractTypeaheadChar,
  type TypeaheadCandidate,
} from '../../../../src/lib/simian-herdr-ui/behaviors/typeahead.ts';
import type { KitKeyEvent } from '../../../../src/lib/simian-herdr-ui/define-primitive.ts';

const CANDIDATES: readonly TypeaheadCandidate[] = [
  { key: 'acc', text: 'Accordion' },
  { key: 'cal', text: 'Calendar' },
  { key: 'car', text: 'Carousel', disabled: true },
  { key: 'com', text: 'Combobox' },
];

function fakeKey(key: string, keyChar?: string): KitKeyEvent {
  return {
    key,
    keystroke: key.toLowerCase(),
    keyChar,
    isHeld: false,
    modifiers: { shift: false, control: false, alt: false, platform: false },
    stopPropagation: () => {},
    isPropagationStopped: () => false,
  };
}

describe('behaviors/typeahead', () => {
  test('buffers multi-character prefixes within timeoutMs, cycles repeated single characters, skips disabled items, and expires cleanly', () => {
    const ta = createTypeahead({ timeoutMs: 400 });

    expect(extractTypeaheadChar(fakeKey('Space'), false)).toBeNull();
    expect(extractTypeaheadChar(fakeKey('Space'), true)).toBe(' ');

    expect(ta.matchFromEvent(fakeKey('c', 'c'), CANDIDATES, null, 1000)).toBe('cal');
    expect(ta.matchFromEvent(fakeKey('o', 'o'), CANDIDATES, 'cal', 1150)).toBe('com');
    expect(ta.getBuffer(1200)).toBe('co');

    // After timeoutMs gap, repeated "c" cycles enabled "C*" options skipping disabled Carousel.
    expect(ta.matchKey('c', CANDIDATES, 'com', 2000)).toBe('cal');
    expect(ta.matchKey('c', CANDIDATES, 'cal', 2100)).toBe('com');
    expect(ta.matchKey('c', CANDIDATES, 'com', 2200)).toBe('cal');

    ta.reset();
    expect(ta.getBuffer(2200)).toBe('');
  });
});
