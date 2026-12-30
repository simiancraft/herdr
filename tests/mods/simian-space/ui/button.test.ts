/**
 * Unit tests for `ui/button.ts` (`button`, covering standard and action variants).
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
const SIZES = ['xs', 'sm', 'md', 'toolbar', 'icon'] as const;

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

function captureHoverCalls(node: RecordedNode): { method: string; args: unknown[] }[] {
  const hoverEntry = [...node.calls].reverse().find((c) => c.method === 'hover');
  if (hoverEntry === undefined || typeof hoverEntry.args[0] !== 'function') return [];
  const fn = hoverEntry.args[0] as (probe: unknown) => unknown;
  const calls: { method: string; args: unknown[] }[] = [];
  const probe: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop === 'symbol') return undefined;
        return (...args: unknown[]) => {
          calls.push({ method: prop, args });
          return probe;
        };
      },
    },
  );
  fn(probe);
  return calls;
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
      toolbar: { textSize: 12, h: 28 },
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

  test('action variant renders fixed-slot height, hover, active, danger, and slot-specific disabled opacity', () => {
    const t = uiTokens();
    const icons = [undefined, 'mods/simian-space/focus.svg'] as const;
    const flags = [false, true] as const;
    const tooltips = [undefined, 'Inspect terminal'] as const;

    for (const icon of icons) {
      for (const active of flags) {
        for (const danger of flags) {
          for (const disabled of flags) {
            for (const tooltip of tooltips) {
              const node = measureRender(() =>
                button(t, {
                  variant: 'action',
                  id: 'act-test',
                  label: 'Assist',
                  icon,
                  active,
                  danger,
                  disabled,
                  tooltip,
                  onClick: () => {},
                }),
              ).result;
              expect(node.idName).toBe('act-test');
              expect(lastCallArg(node, 'h')).toBe(icon !== undefined ? 32 : 30);
              expect(node.tooltipText).toBe(tooltip ?? null);
              expect(node.onClick !== null).toBe(!disabled);
              expect(node.childNodes.some((c) => c.kind === 'svg')).toBe(icon !== undefined);
              if (!disabled) {
                expect(captureHoverCalls(node).length).toBeGreaterThan(0);
              }
            }
          }
        }
      }
    }

    const textDisabled = measureRender(() =>
      button(t, {
        variant: 'action',
        id: 'act-text-dis',
        label: 'Save',
        disabled: true,
        onClick: () => {},
      }),
    ).result;
    expect(textDisabled.onClick).toBeNull();
    expect(lastCallArg(textDisabled, 'opacity')).toBe(OPACITY.disabledText);

    const iconDisabled = measureRender(() =>
      button(t, {
        variant: 'action',
        id: 'act-icon-dis',
        label: 'Focus',
        icon: 'mods/simian-space/focus.svg',
        disabled: true,
        onClick: () => {},
      }),
    ).result;
    expect(iconDisabled.onClick).toBeNull();
    expect(lastCallArg(iconDisabled, 'opacity')).toBe(OPACITY.disabledIcon);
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
    for (const variant of ['standard', 'action'] as const) {
      const unfocused = measureRender(() =>
        button(t, { variant, id: 'btn-focus', label: 'Open', focused: false, onClick: () => {} }),
      );
      const focused = measureRender(() =>
        button(t, { variant, id: 'btn-focus', label: 'Open', focused: true, onClick: () => {} }),
      );

      expect(findById(unfocused.result, 'keyboard-focus-mark')).toBeNull();
      expect(unfocused.result.calls.some((c) => c.method === 'aria_active_descendant')).toBe(false);

      expect(findById(focused.result, 'keyboard-focus-mark')).not.toBeNull();
      expect(lastCallArg(focused.result, 'role')).toBe('button');
      expect(focused.result.calls.some((c) => c.method === 'aria_active_descendant')).toBe(true);
      expect(focused.elements).toBeGreaterThan(unfocused.elements);
    }
  });

  test('stops click propagation so nested button does not trigger parent onClick', () => {
    const t = uiTokens();
    for (const variant of ['standard', 'action'] as const) {
      let parentClicks = 0;
      let buttonClicks = 0;

      const { result } = measureRender(() => {
        const childBtn = button(t, {
          variant,
          id: `inner-btn-${variant}`,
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
    }
  });

  test('omits tooltip attachment with zero extra host calls for absent or whitespace-only tooltips', () => {
    const t = uiTokens();
    for (const variant of ['standard', 'action'] as const) {
      const bare = measureRender(() =>
        button(t, { variant, id: 'btn-no-tip', label: 'Plain', onClick: () => {} }),
      );
      for (const emptyTip of [undefined, '', '   ']) {
        const rendered = measureRender(() =>
          button(t, {
            variant,
            id: 'btn-no-tip',
            label: 'Plain',
            tooltip: emptyTip,
            onClick: () => {},
          }),
        );
        expect(rendered.result.tooltipText).toBeNull();
        expect(rendered.elements).toBe(bare.elements);
        expect(rendered.hostCalls).toBe(bare.hostCalls);
      }
    }
  });
});
