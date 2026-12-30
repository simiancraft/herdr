/**
 * Unit tests for `ui/tab-trigger.ts` (`tabTrigger`).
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
const { tabTrigger } = await importMod<{
  tabTrigger: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/tab-trigger.ts');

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

describe('ui/tab-trigger primitive', () => {
  test('renders horizontal tabTrigger across size, tone, selected, icon, badgeZone, and tooltip axes', () => {
    const t = uiTokens();
    const badge = div().id('tab-badge').child('4');

    const selectedSm = measureRender(() =>
      tabTrigger(t, {
        id: 'tab-delivery',
        label: 'Delivery',
        icon: 'mods/simian-space/factory.svg',
        badgeZone: badge,
        selected: true,
        size: 'sm',
        tone: 'accent',
        tooltip: 'Delivery lane',
        onSelect: () => {},
      }),
    ).result;

    expect(selectedSm.kind).toBe('h_flex');
    expect(lastCallArg(selectedSm, 'h')).toBe(26);
    expect(lastCallArg(selectedSm, 'text_size')).toBe(11.5);
    expect(lastCallArg(selectedSm, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(selectedSm, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(selectedSm, 'text_color')).toBe(t.cyan);
    expect(selectedSm.tooltipText).toBe('Delivery lane');
    expect(findById(selectedSm, 'tab-badge')).not.toBeNull();
    expect(collectText(selectedSm)).toEqual(['Delivery', '4']);

    const idleNeutralMd = measureRender(() =>
      tabTrigger(t, {
        id: 'tab-carving',
        label: 'Carving',
        selected: false,
        size: 'md',
        tone: 'neutral',
        onSelect: () => {},
      }),
    ).result;
    expect(lastCallArg(idleNeutralMd, 'h')).toBe(30);
    expect(lastCallArg(idleNeutralMd, 'text_size')).toBe(12);
    expect(lastCallArg(idleNeutralMd, 'bg')).toBe(t.panelBg);
    expect(lastCallArg(idleNeutralMd, 'border_color')).toBe(t.hairline);

    const selectedNeutral = measureRender(() =>
      tabTrigger(t, {
        id: 'tab-neutral-sel',
        label: 'Carving',
        selected: true,
        tone: 'neutral',
        onSelect: () => {},
      }),
    ).result;
    expect(lastCallArg(selectedNeutral, 'bg')).toBe(t.cardBg);
    expect(lastCallArg(selectedNeutral, 'border_color')).toBe(t.borderStrong);
    expect(lastCallArg(selectedNeutral, 'text_color')).toBe(t.text);
  });

  test('renders stacked tabTrigger for rail navigation in sm and md sizes', () => {
    const t = uiTokens();
    const smStacked = measureRender(() =>
      tabTrigger(t, {
        id: 'nav-universe',
        label: 'Universe',
        icon: 'mods/simian-space/universe.svg',
        selected: true,
        orientation: 'stacked',
        size: 'sm',
        tooltip: 'Universe (1)',
        onSelect: () => {},
      }),
    ).result;

    expect(smStacked.kind).toBe('v_flex');
    expect(lastCallArg(smStacked, 'py')).toBe(4);
    expect(lastCallArg(smStacked, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(smStacked, 'border_b')).toBe(1);
    expect(lastCallArg(smStacked, 'border_color')).toBe(t.cyan);
    expect(smStacked.tooltipText).toBe('Universe (1)');

    const mdStackedIdle = measureRender(() =>
      tabTrigger(t, {
        id: 'nav-events',
        label: 'Events',
        icon: 'mods/simian-space/replay.svg',
        selected: false,
        orientation: 'stacked',
        size: 'md',
        onSelect: () => {},
      }),
    ).result;
    expect(lastCallArg(mdStackedIdle, 'py')).toBe(6);
    expect(lastCallArg(mdStackedIdle, 'border')).toBe(1);
    expect(lastCallArg(mdStackedIdle, 'border_color')).toBe(t.transparent);
  });

  test('disabled omits click handler and pointer cursor and applies disabled opacity', () => {
    const t = uiTokens();
    let selectedCount = 0;

    for (const orientation of ['horizontal', 'stacked'] as const) {
      const { result } = measureRender(() =>
        tabTrigger(t, {
          id: `tab-disabled-${orientation}`,
          label: 'Locked',
          selected: true,
          disabled: true,
          orientation,
          onSelect: () => {
            selectedCount += 1;
          },
        }),
      );
      expect(result.onClick).toBeNull();
      expect(result.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);
      expect(lastCallArg(result, 'opacity')).toBe(OPACITY.disabled);
    }
    expect(selectedCount).toBe(0);
  });

  test('attaches keyboard-focus-mark with tab or button role and adds zero elements unfocused', () => {
    const t = uiTokens();
    const unfocused = measureRender(() =>
      tabTrigger(t, {
        id: 'tab-f',
        label: 'Agents',
        selected: false,
        focused: false,
        onSelect: () => {},
      }),
    );
    const focusedTab = measureRender(() =>
      tabTrigger(t, {
        id: 'tab-f',
        label: 'Agents',
        selected: false,
        focused: true,
        onSelect: () => {},
      }),
    );
    const focusedButton = measureRender(() =>
      tabTrigger(t, {
        id: 'tab-f-btn',
        label: 'Agents',
        selected: false,
        focused: true,
        role: 'button',
        onSelect: () => {},
      }),
    );

    expect(findById(unfocused.result, 'keyboard-focus-mark')).toBeNull();
    expect(findById(focusedTab.result, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(focusedTab.result, 'role')).toBe('tab');
    expect(lastCallArg(focusedButton.result, 'role')).toBe('button');
    expect(focusedTab.elements).toBeGreaterThan(unfocused.elements);
  });

  test('stops click propagation so nested tabTrigger does not fire parent onClick', () => {
    const t = uiTokens();
    let parentClicks = 0;
    let tabClicks = 0;

    const { result } = measureRender(() => {
      const trigger = tabTrigger(t, {
        id: 'nested-tab',
        label: 'Tab',
        selected: false,
        onSelect: () => {
          tabClicks += 1;
        },
      });
      const parent = div()
        .id('outer-host')
        .on_click(() => {
          parentClicks += 1;
        })
        .child(trigger) as unknown as RecordedNode;
      return { parent, trigger };
    });

    const outcome = dispatchBubblingClick([result.parent, result.trigger]);
    expect(outcome.stopped).toBe(true);
    expect(tabClicks).toBe(1);
    expect(parentClicks).toBe(0);
  });
});
