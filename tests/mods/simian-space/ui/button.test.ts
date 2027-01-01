/**
 * Unit tests for `ui/button.ts` (`button`, covering all discriminated variants).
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
  signsOf,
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

  test('bare-icon variant renders 28x28 icon button without root text styles and honors disabled and hover', () => {
    const t = uiTokens();
    let clicks = 0;
    const active = measureRender(() =>
      button(t, {
        variant: 'bare-icon',
        id: 'inspector-close',
        icon: 'mods/simian-space/close.svg',
        tooltip: 'Close inspector (Esc)',
        onClick: () => {
          clicks += 1;
        },
      }),
    ).result;

    expect(active.idName).toBe('inspector-close');
    expect(lastCallArg(active, 'w')).toBe(28);
    expect(lastCallArg(active, 'h')).toBe(28);
    expect(active.calls.some((c) => c.method === 'text_size')).toBe(false);
    expect(active.calls.some((c) => c.method === 'text_color')).toBe(false);
    expect(active.tooltipText).toBe('Close inspector (Esc)');
    expect(captureHoverCalls(active)).toEqual([{ method: 'bg', args: [t.hoverBg] }]);
    const iconSvg = active.childNodes.find((c) => c.kind === 'svg');
    expect(iconSvg).toBeDefined();
    if (iconSvg) expect(lastCallArg(iconSvg, 'text_color')).toBe(t.textMuted);

    const outcome = dispatchBubblingClick([active]);
    expect(outcome.stopped).toBe(true);
    expect(clicks).toBe(1);

    const disabled = measureRender(() =>
      button(t, {
        variant: 'bare-icon',
        id: 'inspector-close-dis',
        icon: 'mods/simian-space/close.svg',
        disabled: true,
        onClick: () => {
          clicks += 1;
        },
      }),
    ).result;
    expect(disabled.onClick).toBeNull();
    expect(lastCallArg(disabled, 'opacity')).toBe(OPACITY.disabled);
    const disSvg = disabled.childNodes.find((c) => c.kind === 'svg');
    if (disSvg) expect(lastCallArg(disSvg, 'text_color')).toBe(t.textDim);
  });

  test('standard variant covers ghost-clear, muted disabled bg, pill inline div, and success iconTone', () => {
    const t = uiTokens();
    const pipSelected = measureRender(() =>
      button(t, {
        id: 'tl-pip-1',
        tone: 'ghost-clear',
        size: 'pip',
        selected: true,
        label: 'Event',
        onClick: () => {},
      }),
    ).result;
    expect(lastCallArg(pipSelected, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(pipSelected, 'border_color')).toBe(t.cyan);
    expect(captureHoverCalls(pipSelected)).toEqual([{ method: 'bg', args: [t.cyanFill] }]);

    const mutedDisabled = measureRender(() =>
      button(t, {
        id: 'exit-prev',
        tone: 'muted',
        size: 'xs',
        label: 'Prev',
        disabled: true,
        onClick: () => {},
      }),
    ).result;
    expect(lastCallArg(mutedDisabled, 'bg')).toBe(t.cardBg);
    expect(lastCallArg(mutedDisabled, 'text_color')).toBe(t.textDim);

    const pill = measureRender(() =>
      button(t, {
        id: 'notice-dismiss',
        tone: 'surface',
        size: 'pill',
        label: 'Dismiss',
        onClick: () => {},
      }),
    ).result;
    expect(pill.kind).toBe('div');

    const liveReturn = measureRender(() =>
      button(t, {
        id: 'return-live',
        tone: 'dense',
        size: 'sm',
        icon: 'mods/simian-space/live.svg',
        iconTone: 'success',
        label: 'Live',
        onClick: () => {},
      }),
    ).result;
    const liveSvg = liveReturn.childNodes.find((c) => c.kind === 'svg');
    expect(liveSvg).toBeDefined();
    if (liveSvg) expect(lastCallArg(liveSvg, 'text_color')).toBe(t.working);
  });

  test('compact variant renders every closed tone and size and honors stopMouseDown', () => {
    const t = uiTokens();
    const compactTones = [
      'default',
      'danger',
      'gold',
      'quiet',
      'ghost',
      'muted',
      'panel-dim',
    ] as const;
    for (const tone of compactTones) {
      const node = measureRender(() =>
        button(t, {
          variant: 'compact',
          id: `cmp-${tone}`,
          label: tone,
          tone,
          size: 'sm',
          onClick: () => {},
        }),
      ).result;
      expect(node.kind).toBe('div');
      expect(captureHoverCalls(node).length).toBeGreaterThan(0);
    }

    const panelSelected = measureRender(() =>
      button(t, {
        variant: 'compact',
        id: 'phase-exits',
        label: 'Exits',
        tone: 'panel-dim',
        size: 'mini',
        layout: 'intrinsic',
        selected: true,
        stopMouseDown: true,
        onClick: () => {},
      }),
    ).result;
    expect(lastCallArg(panelSelected, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(panelSelected, 'border_color')).toBe(t.cyan);
    expect(panelSelected.mouseDown.has('left')).toBe(true);
    let stopped = false;
    panelSelected.mouseDown.get('left')?.(
      {},
      {
        stop_propagation: () => {
          stopped = true;
        },
      },
    );
    expect(stopped).toBe(true);

    const dangerSelected = measureRender(() =>
      button(t, {
        variant: 'compact',
        id: 'retry-sel',
        label: 'Retry',
        tone: 'danger',
        size: 'md',
        selected: true,
        onClick: () => {},
      }),
    ).result;
    expect(lastCallArg(dangerSelected, 'border_color')).toBe(t.error);
    expect(lastCallArg(dangerSelected, 'text_color')).toBe(t.text);

    const compactDisabled = measureRender(() =>
      button(t, {
        variant: 'compact',
        id: 'refresh-dis',
        label: 'Refreshing...',
        tone: 'quiet',
        disabled: true,
        onClick: () => {},
      }),
    ).result;
    expect(compactDisabled.onClick).toBeNull();
    expect(compactDisabled.calls.some((c) => c.method === 'opacity')).toBe(false);
    expect(lastCallArg(compactDisabled, 'text_color')).toBe(t.textDim);
  });

  test('inline, chip, and link variants render closed palettes, sizes, hover, and disabled states', () => {
    const t = uiTokens();
    const inlineNode = measureRender(() =>
      button(t, {
        variant: 'inline',
        id: 'inline-focus',
        icon: 'mods/simian-space/focus.svg',
        label: 'Focus agent',
        onClick: () => {},
      }),
    ).result;
    expect(inlineNode.kind).toBe('h_flex');
    expect(collectText(inlineNode)).toEqual(['Focus agent']);
    expect(captureHoverCalls(inlineNode)).toEqual([
      { method: 'bg', args: [t.cyanFill] },
      { method: 'text_color', args: [t.cyan] },
    ]);

    for (const tone of ['default', 'attention', 'quiet', 'ghost', 'dense'] as const) {
      const chip = measureRender(() =>
        button(t, {
          variant: 'chip',
          id: `chip-${tone}`,
          label: tone,
          tone,
          size: 'sm',
          onClick: () => {},
        }),
      ).result;
      expect(chip.kind).toBe('div');
      expect(lastCallArg(chip, 'border_color')).toBeDefined();
    }

    const xsChip = measureRender(() =>
      button(t, {
        variant: 'chip',
        id: 'chip-xs',
        label: 'Zoom',
        tone: 'ghost',
        size: 'xs',
        onClick: () => {},
      }),
    ).result;
    expect(xsChip.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);

    const pillChip = measureRender(() =>
      button(t, {
        variant: 'chip',
        id: 'chip-pill',
        label: '+4',
        tone: 'dense',
        size: 'pill',
        onClick: () => {},
      }),
    ).result;
    expect(lastCallArg(pillChip, 'h')).toBe(20);
    expect(pillChip.calls.some((c) => c.method === 'flex')).toBe(true);

    const mdChip = measureRender(() =>
      button(t, {
        variant: 'chip',
        id: 'chip-md',
        label: 'Parent',
        tone: 'quiet',
        size: 'md',
        onClick: () => {},
      }),
    ).result;
    expect(mdChip.kind).toBe('h_flex');

    for (const tone of ['default', 'violet', 'muted'] as const) {
      const link = measureRender(() =>
        button(t, {
          variant: 'link',
          id: `link-${tone}`,
          label: 'Jump',
          tone,
          size: 'md',
          onClick: () => {},
        }),
      ).result;
      expect(link.kind).toBe('div');
      expect(captureHoverCalls(link)).toEqual([{ method: 'text_color', args: [t.text] }]);
    }

    const linkDis = measureRender(() =>
      button(t, {
        variant: 'link',
        id: 'link-dis',
        label: 'Jump',
        tone: 'violet',
        size: 'xs',
        disabled: true,
        onClick: () => {},
      }),
    ).result;
    expect(linkDis.onClick).toBeNull();
    expect(lastCallArg(linkDis, 'opacity')).toBe(OPACITY.disabled);
    expect(lastCallArg(linkDis, 'text_color')).toBe(t.textDim);

    const outside = button(t, {
      variant: 'link',
      id: 'link-out',
      icon: 'mods/simian-space/external.svg',
      label: 'The design note',
      onClick: () => {},
    });
    expect(signsOf(outside)).toBe('[external] The design note');
    expect(lastCallArg(outside.childNodes[0] as RecordedNode, 'text_color')).toBe(t.link);
  });
});
