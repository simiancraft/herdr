import { describe, expect, test } from 'bun:test';
import {
  collectText,
  collectTooltips,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { interactiveDot } = await importMod<{
  interactiveDot: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/pip.ts');

describe('ui/pip primitive', () => {
  test('composes selection, semantic tone, focus mark, and stops click propagation', () => {
    const t = uiTokens();
    let clicked = 0;
    let stopped = 0;
    const cx = {
      ...makeFakeContext(),
      stop_propagation: () => {
        stopped += 1;
      },
    };

    const pip = interactiveDot(t, {
      id: 'tl-pip-ev-1',
      tone: 'blocked',
      label: 'Permission requested',
      selected: true,
      focused: true,
      tooltip: '14:20 · Permission requested',
      onClick: () => {
        clicked += 1;
      },
    });

    expect(pip.idName).toBe('tl-pip-ev-1');
    expect(lastCallArg(pip, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(pip, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(pip, 'text_color')).toBe(t.cyan);
    expect(collectTooltips(pip)).toEqual(['14:20 · Permission requested']);
    expect(collectText(pip)).toEqual(['Permission requested']);
    expect(findById(pip, 'keyboard-focus-mark')).not.toBeNull();

    // Inner dot preserves semantic blocked color even while selected.
    expect(lastCallArg(pip.childNodes[0] as RecordedNode, 'bg')).toBe(t.blocked);

    expect(pip.calls.some((c) => c.method === 'cursor_pointer')).toBe(true);
    expect(pip.onClick).not.toBeNull();
    pip.onClick?.({}, cx);
    expect(clicked).toBe(1);
    expect(stopped).toBe(1);
  });

  test('supports label-free pip and disabled state', () => {
    const t = uiTokens();
    let clicked = 0;
    const pip = interactiveDot(t, {
      id: 'sys-pip-1',
      tone: 'done',
      disabled: true,
      onClick: () => {
        clicked += 1;
      },
    });

    expect(pip.childNodes.length).toBe(1);
    expect(lastCallArg(pip, 'opacity')).toBe(0.45);
    expect(lastCallArg(pip, 'text_color')).toBe(t.textDim);
    expect(pip.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);
    expect(pip.calls.some((c) => c.method === 'hover')).toBe(false);
    expect(pip.onClick).toBeNull();
    expect(clicked).toBe(0);
  });
});
