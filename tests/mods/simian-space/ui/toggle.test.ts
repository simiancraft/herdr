/**
 * Unit tests for `ui/toggle.ts` (`toggle`).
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
const { toggle } = await importMod<{
  toggle: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/toggle.ts');

const TONES = ['cyan', 'attention', 'neutral'] as const;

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

describe('ui/toggle primitive', () => {
  test('renders pressed and unpressed states for every tone axis', () => {
    const t = uiTokens();
    const expectedPressed: Record<
      (typeof TONES)[number],
      { bg: string; border: string; text: string }
    > = {
      cyan: { bg: t.cyanFill ?? '', border: t.cyan ?? '', text: t.cyan ?? '' },
      attention: { bg: t.blockedFill ?? '', border: t.blocked ?? '', text: t.blocked ?? '' },
      neutral: { bg: t.cardBg ?? '', border: t.borderStrong ?? '', text: t.text ?? '' },
    };

    for (const tone of TONES) {
      const idle = measureRender(() =>
        toggle(t, {
          id: `tgl-${tone}-idle`,
          label: 'Mode',
          tone,
          pressed: false,
          onClick: () => {},
        }),
      ).result;
      expect(lastCallArg(idle, 'bg')).toBe(t.panelBg);
      expect(lastCallArg(idle, 'border_color')).toBe(t.hairline);

      const pressed = measureRender(() =>
        toggle(t, {
          id: `tgl-${tone}-pressed`,
          label: 'Mode',
          tone,
          pressed: true,
          onClick: () => {},
        }),
      ).result;
      expect(lastCallArg(pressed, 'bg')).toBe(expectedPressed[tone].bg);
      expect(lastCallArg(pressed, 'border_color')).toBe(expectedPressed[tone].border);
      expect(lastCallArg(pressed, 'text_color')).toBe(expectedPressed[tone].text);
    }
  });

  test('renders sm and md sizes, icon, badgeZone, width, and tooltip', () => {
    const t = uiTokens();
    const badge = div().id('tgl-badge').child('2');

    const sm = measureRender(() =>
      toggle(t, {
        id: 'tgl-sm',
        label: 'Static',
        size: 'sm',
        width: 64,
        pressed: true,
        icon: 'mods/simian-space/activity.svg',
        badgeZone: badge,
        tooltip: 'Toggle reduced motion',
        onClick: () => {},
      }),
    ).result;
    expect(lastCallArg(sm, 'h')).toBe(26);
    expect(lastCallArg(sm, 'w')).toBe(64);
    expect(lastCallArg(sm, 'text_size')).toBe(11.5);
    expect(sm.tooltipText).toBe('Toggle reduced motion');
    expect(findById(sm, 'tgl-badge')).not.toBeNull();
    expect(collectText(sm)).toEqual(['Static', '2']);

    const md = measureRender(() =>
      toggle(t, {
        id: 'tgl-md',
        label: 'All',
        size: 'md',
        pressed: false,
        onClick: () => {},
      }),
    ).result;
    expect(lastCallArg(md, 'px')).toBe(10);
    expect(lastCallArg(md, 'py')).toBe(5);
    expect(lastCallArg(md, 'text_size')).toBe(12);
  });

  test('disabled omits click handler and pointer cursor and applies disabled opacity', () => {
    const t = uiTokens();
    let clicks = 0;
    const { result } = measureRender(() =>
      toggle(t, {
        id: 'tgl-disabled',
        label: 'Locked',
        pressed: true,
        disabled: true,
        onClick: () => {
          clicks += 1;
        },
      }),
    );

    expect(result.onClick).toBeNull();
    expect(result.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);
    expect(lastCallArg(result, 'opacity')).toBe(OPACITY.disabled);
    expect(lastCallArg(result, 'bg')).toBe(t.panelBg);
    expect(lastCallArg(result, 'border_color')).toBe(t.hairline);
    expect(lastCallArg(result, 'text_color')).toBe(t.textDim);
    expect(clicks).toBe(0);
  });

  test('attaches keyboard-focus-mark when focused and adds zero elements when unfocused', () => {
    const t = uiTokens();
    const unfocused = measureRender(() =>
      toggle(t, {
        id: 'tgl-focus',
        label: 'Attention',
        pressed: false,
        focused: false,
        onClick: () => {},
      }),
    );
    const focused = measureRender(() =>
      toggle(t, {
        id: 'tgl-focus',
        label: 'Attention',
        pressed: false,
        focused: true,
        onClick: () => {},
      }),
    );

    expect(findById(unfocused.result, 'keyboard-focus-mark')).toBeNull();
    expect(findById(focused.result, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(focused.result, 'role')).toBe('button');
    expect(focused.elements).toBeGreaterThan(unfocused.elements);
  });

  test('stops click propagation so nested toggle does not trigger parent onClick', () => {
    const t = uiTokens();
    let parentClicks = 0;
    let toggleClicks = 0;

    const { result } = measureRender(() => {
      const childToggle = toggle(t, {
        id: 'inner-toggle',
        label: 'Scan',
        pressed: false,
        onClick: () => {
          toggleClicks += 1;
        },
      });
      const parentCard = div()
        .id('outer-panel')
        .on_click(() => {
          parentClicks += 1;
        })
        .child(childToggle) as unknown as RecordedNode;
      return { parentCard, childToggle };
    });

    const outcome = dispatchBubblingClick([result.parentCard, result.childToggle]);
    expect(outcome.stopped).toBe(true);
    expect(toggleClicks).toBe(1);
    expect(parentClicks).toBe(0);
  });
});
