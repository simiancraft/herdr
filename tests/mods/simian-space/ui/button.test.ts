/**
 * Unit tests for `ui/button.ts` (`button`).
 */

import { describe, expect, test } from 'bun:test';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  measureRender,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

interface ChainableNode extends RecordedNode {
  id(name: string): ChainableNode;
  on_click(fn: () => void): ChainableNode;
  child(c: unknown): ChainableNode;
}

const { div } = (await import('gpui-kit' as string)) as { div: () => ChainableNode };
const { OPACITY, uiTokens } = await importMod<{
  OPACITY: Record<string, number>;
  uiTokens: () => Record<string, string>;
}>('ui/tokens.ts');
const { button } = await importMod<{
  button: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/button.ts');

const TONES = ['default', 'accent', 'attention', 'danger', 'quiet'] as const;
const SIZES = ['xs', 'sm', 'md', 'icon'] as const;

function dispatchBubblingClick(ancestorsAndTarget: readonly RecordedNode[]): {
  stopped: boolean;
} {
  let stopped = false;
  const cx = {
    stop_propagation: () => {
      stopped = true;
    },
  };
  for (let i = ancestorsAndTarget.length - 1; i >= 0; i -= 1) {
    const node = ancestorsAndTarget[i];
    if (node?.onClick !== null && node?.onClick !== undefined) {
      node.onClick({}, cx);
    }
    if (stopped) break;
  }
  return { stopped };
}

describe('ui/button primitive', () => {
  test('renders every tone axis with distinct closed-table colors', () => {
    const t = uiTokens();
    const expected: Record<(typeof TONES)[number], { bg: string; border: string; text: string }> = {
      default: { bg: t.cardBg ?? '', border: t.borderStrong ?? '', text: t.text ?? '' },
      accent: { bg: t.cyanFill ?? '', border: t.cyan ?? '', text: t.cyan ?? '' },
      attention: { bg: t.blockedFill ?? '', border: t.blocked ?? '', text: t.blocked ?? '' },
      danger: { bg: t.errorFill ?? '', border: t.error ?? '', text: t.error ?? '' },
      quiet: { bg: t.transparent ?? '', border: t.hairline ?? '', text: t.textMuted ?? '' },
    };

    for (const tone of TONES) {
      const { result } = measureRender(() =>
        button(t, {
          id: `btn-${tone}`,
          label: `Tone ${tone}`,
          tone,
          onClick: () => {},
        }),
      );
      expect(result.idName).toBe(`btn-${tone}`);
      expect(lastCallArg(result, 'bg')).toBe(expected[tone].bg);
      expect(lastCallArg(result, 'border_color')).toBe(expected[tone].border);
      expect(lastCallArg(result, 'text_color')).toBe(expected[tone].text);
    }
  });

  test('renders every size and layout axis', () => {
    const t = uiTokens();
    const expectedSizes: Record<
      (typeof SIZES)[number],
      { textSize: number; h?: number; w?: number; py?: number }
    > = {
      xs: { textSize: 10.5, py: 1 },
      sm: { textSize: 11.5, h: 26 },
      md: { textSize: 12, h: 30 },
      icon: { textSize: 12, w: 28, h: 28 },
    };

    for (const size of SIZES) {
      const { result } = measureRender(() =>
        button(t, {
          id: `btn-sz-${size}`,
          label: size === 'icon' ? undefined : 'Run',
          icon: 'mods/simian-space/focus.svg',
          size,
          onClick: () => {},
        }),
      );
      expect(lastCallArg(result, 'text_size')).toBe(expectedSizes[size].textSize);
      if (expectedSizes[size].h !== undefined) {
        expect(lastCallArg(result, 'h')).toBe(expectedSizes[size].h);
      }
      if (expectedSizes[size].w !== undefined) {
        expect(lastCallArg(result, 'w')).toBe(expectedSizes[size].w);
      }
      if (expectedSizes[size].py !== undefined) {
        expect(lastCallArg(result, 'py')).toBe(expectedSizes[size].py);
      }
    }

    const autoBtn = measureRender(() =>
      button(t, { id: 'btn-auto', label: 'Auto', layout: 'auto', onClick: () => {} }),
    ).result;
    const fillBtn = measureRender(() =>
      button(t, { id: 'btn-fill', label: 'Fill', layout: 'fill', onClick: () => {} }),
    ).result;
    expect(autoBtn.calls.some((c) => c.method === 'flex_none')).toBe(true);
    expect(fillBtn.calls.some((c) => c.method === 'flex_1')).toBe(true);
  });

  test('composes selected state independently with tone, icon, and trailingZone', () => {
    const t = uiTokens();
    const trailing = div().id('btn-trailing').child('3');
    const defaultSelected = measureRender(() =>
      button(t, {
        id: 'btn-sel-default',
        label: 'Filter',
        tone: 'default',
        selected: true,
        icon: 'mods/simian-space/live.svg',
        trailingZone: trailing,
        tooltip: 'Active filter',
        onClick: () => {},
      }),
    ).result;

    expect(lastCallArg(defaultSelected, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(defaultSelected, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(defaultSelected, 'text_color')).toBe(t.cyan);
    expect(defaultSelected.tooltipText).toBe('Active filter');
    expect(findById(defaultSelected, 'btn-trailing')).not.toBeNull();
    expect(collectText(defaultSelected)).toEqual(['Filter', '3']);

    const attentionSelected = measureRender(() =>
      button(t, {
        id: 'btn-sel-attn',
        label: 'Needs you',
        tone: 'attention',
        selected: true,
        onClick: () => {},
      }),
    ).result;
    expect(lastCallArg(attentionSelected, 'bg')).toBe(t.blockedFill);
    expect(lastCallArg(attentionSelected, 'border_color')).toBe(t.blocked);
    expect(lastCallArg(attentionSelected, 'text_color')).toBe(t.blocked);
  });

  test('disabled omits click handler and pointer cursor and applies disabled styling', () => {
    const t = uiTokens();
    let clicked = 0;
    const { result } = measureRender(() =>
      button(t, {
        id: 'btn-disabled',
        label: 'Save',
        tone: 'accent',
        disabled: true,
        onClick: () => {
          clicked += 1;
        },
      }),
    );

    expect(result.onClick).toBeNull();
    expect(result.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);
    expect(result.calls.some((c) => c.method === 'hover')).toBe(false);
    expect(lastCallArg(result, 'opacity')).toBe(OPACITY.disabled);
    expect(lastCallArg(result, 'bg')).toBe(t.panelBg);
    expect(lastCallArg(result, 'border_color')).toBe(t.hairline);
    expect(lastCallArg(result, 'text_color')).toBe(t.textDim);
    expect(clicked).toBe(0);
  });

  test('attaches keyboard-focus-mark when focused and adds zero elements when unfocused', () => {
    const t = uiTokens();
    const unfocused = measureRender(() =>
      button(t, { id: 'btn-focus', label: 'Open', focused: false, onClick: () => {} }),
    );
    const focused = measureRender(() =>
      button(t, { id: 'btn-focus', label: 'Open', focused: true, onClick: () => {} }),
    );

    expect(findById(unfocused.result, 'keyboard-focus-mark')).toBeNull();
    expect(unfocused.result.calls.some((c) => c.method === 'aria_active_descendant')).toBe(false);

    expect(findById(focused.result, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(focused.result, 'role')).toBe('button');
    expect(focused.result.calls.some((c) => c.method === 'aria_active_descendant')).toBe(true);
    expect(focused.elements).toBeGreaterThan(unfocused.elements);
  });

  test('stops click propagation so nested button does not trigger parent onClick', () => {
    const t = uiTokens();
    let parentClicks = 0;
    let buttonClicks = 0;

    const { result } = measureRender(() => {
      const childBtn = button(t, {
        id: 'inner-btn',
        label: 'Inner',
        onClick: () => {
          buttonClicks += 1;
        },
      });
      const parentCard = div()
        .id('outer-card')
        .on_click(() => {
          parentClicks += 1;
        })
        .child(childBtn) as unknown as RecordedNode;
      return { parentCard, childBtn };
    });

    const outcome = dispatchBubblingClick([result.parentCard, result.childBtn]);
    expect(outcome.stopped).toBe(true);
    expect(buttonClicks).toBe(1);
    expect(parentClicks).toBe(0);
  });
});
