import { describe, expect, test } from 'bun:test';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
  signsOf,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { disclosureToggle } = await importMod<{
  disclosureToggle: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/disclosure.ts');

function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

describe('disclosureToggle primitive', () => {
  test('renders button, inline, and block variants with tone colors', () => {
    const t = uiTokens();
    const buttonToggle = disclosureToggle(t, {
      id: 'more-btn',
      label: '+4 more',
      expanded: false,
      variant: 'button',
      tone: 'link',
      onToggle: () => {},
    });
    expect(lastCallArg(buttonToggle, 'bg')).toBe(t.panelBg);
    expect(lastCallArg(buttonToggle, 'border')).toBe(1);
    expect(lastCallArg(buttonToggle, 'text_color')).toBe(t.link);
    expect(collectText(buttonToggle)).toEqual(['+4 more']);

    const inlineToggle = disclosureToggle(t, {
      id: 'more-inline',
      label: '+3 more',
      expanded: false,
      variant: 'inline',
      tone: 'cyan',
      showChevron: true,
      onToggle: () => {},
    });
    expect(hasCall(inlineToggle, 'border')).toBe(false);
    expect(lastCallArg(inlineToggle, 'text_color')).toBe(t.cyan);
    expect(signsOf(inlineToggle)).toBe('[chevron-down] +3 more');
    expect(inlineToggle.texts).toEqual(['+3 more']);

    const blockToggle = disclosureToggle(t, {
      id: 'less-block',
      label: 'Show less',
      expanded: true,
      variant: 'block',
      tone: 'neutral',
      showChevron: true,
      onToggle: () => {},
    });
    expect(lastCallArg(blockToggle, 'bg')).toBe(t.cardBg);
    expect(lastCallArg(blockToggle, 'h')).toBe(30);
    expect(lastCallArg(blockToggle, 'text_color')).toBe(t.textMuted);
    expect(signsOf(blockToggle)).toBe('[chevron-up] Show less');
    expect(blockToggle.texts).toEqual(['Show less']);
  });

  test('stops propagation on click, honors disabled, and supports focus mark and tooltip', () => {
    const t = uiTokens();
    let toggles = 0;
    const node = disclosureToggle(t, {
      id: 'toggle-more',
      label: 'Show all',
      expanded: false,
      focused: true,
      tooltip: 'Expand remaining items',
      onToggle: () => {
        toggles += 1;
      },
    });
    expect(node.tooltipText).toBe('Expand remaining items');
    expect(findById(node, 'keyboard-focus-mark')).not.toBeNull();

    let stopped = false;
    node.onClick?.(
      { click_count: 1 },
      {
        stop_propagation: () => {
          stopped = true;
        },
      },
    );
    expect(stopped).toBe(true);
    expect(toggles).toBe(1);

    let disabledToggles = 0;
    const disabledNode = disclosureToggle(t, {
      id: 'toggle-disabled',
      label: 'Show all',
      expanded: false,
      disabled: true,
      onToggle: () => {
        disabledToggles += 1;
      },
    });
    expect(lastCallArg(disabledNode, 'disabled')).toBe(true);
    expect(lastCallArg(disabledNode, 'opacity')).toBe(0.45);
    expect(lastCallArg(disabledNode, 'text_color')).toBe(t.textDim);
    expect(disabledNode.onClick).toBeNull();
    expect(disabledToggles).toBe(0);
  });
});
