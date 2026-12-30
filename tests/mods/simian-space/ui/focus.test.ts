import { describe, expect, test } from 'bun:test';
import {
  createNode,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  measureRender,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const focusMod = await importMod<{
  applyKeyboardFocusMark: (
    el: RecordedNode,
    t: Record<string, string>,
    focused: boolean,
    ariaRole?: string,
  ) => RecordedNode;
}>('ui/focus.ts');

describe('ui/focus primitive', () => {
  test('returns element untouched with zero extra elements or host calls when unfocused', () => {
    const t = uiTokens();
    const base = createNode('div');
    const measured = measureRender(() => focusMod.applyKeyboardFocusMark(base, t, false));

    expect(measured.result).toBe(base);
    expect(measured.elements).toBe(0);
    expect(measured.hostCalls).toBe(0);
    expect(findById(measured.result, 'keyboard-focus-mark')).toBeNull();
  });

  test('attaches warm-white inset focus frame and accessibility attributes when focused', () => {
    const t = uiTokens();
    const base = createNode('div');
    const focused = focusMod.applyKeyboardFocusMark(base, t, true, 'row');

    expect(focused.calls.some((c) => c.method === 'relative')).toBe(true);
    expect(lastCallArg(focused, 'role')).toBe('row');
    expect(focused.calls.some((c) => c.method === 'aria_active_descendant')).toBe(true);

    const mark = findById(focused, 'keyboard-focus-mark');
    expect(mark).not.toBeNull();
    expect(mark?.isAbsolute).toBe(true);
    expect(lastCallArg(mark as RecordedNode, 'border')).toBe(1);
    expect(lastCallArg(mark as RecordedNode, 'border_color')).toBe(t.focusSep);

    const inner = mark?.childNodes[0];
    expect(inner).toBeDefined();
    expect(lastCallArg(inner as RecordedNode, 'border')).toBe(2);
    expect(lastCallArg(inner as RecordedNode, 'border_color')).toBe(t.focusRing);
  });

  test('defaults aria role to button when focused', () => {
    const t = uiTokens();
    const focused = focusMod.applyKeyboardFocusMark(createNode('div'), t, true);
    expect(lastCallArg(focused, 'role')).toBe('button');
  });

  test('supports explicit tab aria role when focused', () => {
    const t = uiTokens();
    const focused = focusMod.applyKeyboardFocusMark(createNode('div'), t, true, 'tab');
    expect(lastCallArg(focused, 'role')).toBe('tab');
    expect(focused.childNodes.length).toBe(1);
    expect(findById(focused, 'keyboard-focus-mark')).not.toBeNull();
  });
});
