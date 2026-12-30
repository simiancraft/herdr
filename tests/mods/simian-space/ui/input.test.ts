/**
 * Unit tests for `ui/input.ts` (`textInput`).
 */

import { describe, expect, test } from 'bun:test';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeInputState,
  measureRender,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

interface ChainableNode extends RecordedNode {
  id(name: string): ChainableNode;
  on_mouse_down(btn: string, fn: () => void): ChainableNode;
  child(c: unknown): ChainableNode;
}

const { div } = (await import('gpui-kit' as string)) as { div: () => ChainableNode };
const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { textInput } = await importMod<{
  textInput: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/input.ts');

function dispatchBubblingMouseDown(ancestorsAndTarget: readonly RecordedNode[]): {
  stopped: boolean;
} {
  let stopped = false;
  const cx = {
    stop_propagation: () => {
      stopped = true;
    },
  };
  for (let i = ancestorsAndTarget.length - 1; i >= 0; i -= 1) {
    const handler = ancestorsAndTarget[i]?.mouseDown.get('left');
    if (handler !== undefined) {
      handler({}, cx);
    }
    if (stopped) break;
  }
  return { stopped };
}

describe('ui/input primitive', () => {
  test('renders sm and md sizes wrapping gpui-base Input.new(state)', () => {
    const t = uiTokens();
    const state = makeFakeInputState({ placeholder: 'Filter lane...' });

    const sm = measureRender(() => textInput(t, { id: 'lane-search', state, size: 'sm' })).result;
    expect(sm.idName).toBe('lane-search');
    expect(lastCallArg(sm, 'px')).toBe(9);
    expect(lastCallArg(sm, 'py')).toBe(6);
    expect(lastCallArg(sm, 'text_size')).toBe(12.5);
    expect(sm.childNodes.some((c) => c.kind === 'Input')).toBe(true);

    const md = measureRender(() => textInput(t, { id: 'board-url', state, size: 'md' })).result;
    expect(md.idName).toBe('board-url');
    expect(lastCallArg(md, 'h')).toBe(34);
    expect(lastCallArg(md, 'px')).toBe(10);
    expect(lastCallArg(md, 'text_size')).toBe(12.5);
    expect(md.childNodes.some((c) => c.kind === 'Input')).toBe(true);
  });

  test('applies default, valid, invalid tone and invalid flag via closed lookup table', () => {
    const t = uiTokens();
    const state = makeFakeInputState();

    const defaultEl = measureRender(() =>
      textInput(t, { id: 'inp-default', state, tone: 'default' }),
    ).result;
    expect(lastCallArg(defaultEl, 'border_color')).toBe(t.borderStrong);

    const validEl = measureRender(() =>
      textInput(t, { id: 'inp-valid', state, tone: 'valid' }),
    ).result;
    expect(lastCallArg(validEl, 'border_color')).toBe(t.working);

    const invalidTone = measureRender(() =>
      textInput(t, { id: 'inp-invalid-tone', state, tone: 'invalid' }),
    ).result;
    expect(lastCallArg(invalidTone, 'border_color')).toBe(t.error);

    const invalidFlag = measureRender(() =>
      textInput(t, { id: 'inp-invalid-flag', state, tone: 'valid', invalid: true }),
    ).result;
    expect(lastCallArg(invalidFlag, 'border_color')).toBe(t.error);
  });

  test('mounts leadingZone, trailingZone, and tooltip around the input', () => {
    const t = uiTokens();
    const state = makeFakeInputState();
    const lead = div().id('inp-lead').child('Search');
    const clear = div().id('inp-clear').child('Clear');

    const { result } = measureRender(() =>
      textInput(t, {
        id: 'inp-slots',
        state,
        leadingZone: lead,
        trailingZone: clear,
        tooltip: 'Filter cards in this lane',
      }),
    );

    expect(result.tooltipText).toBe('Filter cards in this lane');
    expect(findById(result, 'inp-lead')).not.toBeNull();
    expect(findById(result, 'inp-clear')).not.toBeNull();
    expect(result.childNodes.map((c) => c.idName ?? c.kind)).toEqual([
      'inp-lead',
      'Input',
      'inp-clear',
    ]);
  });

  test('disabled renders read-only text without interactive Input or mouse-down handler', () => {
    const t = uiTokens();
    const state = makeFakeInputState();
    state.set_value('https://example.test/board');

    const { result } = measureRender(() =>
      textInput(t, {
        id: 'inp-disabled',
        state,
        disabled: true,
      }),
    );

    expect(result.childNodes.some((c) => c.kind === 'Input')).toBe(false);
    expect(result.mouseDown.has('left')).toBe(false);
    expect(lastCallArg(result, 'opacity')).toBe(0.55);
    expect(lastCallArg(result, 'bg')).toBe(t.panelBg);
    expect(lastCallArg(result, 'border_color')).toBe(t.hairline);
    expect(lastCallArg(result, 'text_color')).toBe(t.textDim);
    expect(collectText(result)).toEqual(['https://example.test/board']);
  });

  test('attaches keyboard-focus-mark with text_input role when focused and adds zero elements unfocused', () => {
    const t = uiTokens();
    const state = makeFakeInputState();

    const unfocused = measureRender(() => textInput(t, { id: 'inp-f', state, focused: false }));
    const focused = measureRender(() => textInput(t, { id: 'inp-f', state, focused: true }));

    expect(findById(unfocused.result, 'keyboard-focus-mark')).toBeNull();
    expect(findById(focused.result, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(focused.result, 'role')).toBe('text_input');
    expect(focused.elements).toBeGreaterThan(unfocused.elements);
  });

  test('stops left mouse-down propagation so clicking input does not bubble to parent container', () => {
    const t = uiTokens();
    const state = makeFakeInputState();
    let parentMouseDowns = 0;

    const { result } = measureRender(() => {
      const inputEl = textInput(t, { id: 'nested-inp', state });
      const parent = div()
        .id('outer-form-surface')
        .on_mouse_down('left', () => {
          parentMouseDowns += 1;
        })
        .child(inputEl) as unknown as RecordedNode;
      return { parent, inputEl };
    });

    const outcome = dispatchBubblingMouseDown([result.parent, result.inputEl]);
    expect(outcome.stopped).toBe(true);
    expect(parentMouseDowns).toBe(0);
  });
});
