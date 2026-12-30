/**
 * Unit tests for `ui/tabs.ts` (`tabs`).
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
const { tabs } = await importMod<{
  tabs: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/tabs.ts');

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

describe('ui/tabs primitive', () => {
  test('arranges items in a horizontal row with tab_list role, wrap, tooltip, and trigger styling', () => {
    const t = uiTokens();
    const badge = div().id('tab-badge').child('4');

    const row = measureRender(() =>
      tabs(t, {
        id: 'bar-row',
        gap: 8,
        wrap: true,
        tooltip: 'Branch tabs',
        items: [
          {
            id: 'tab-delivery',
            label: 'Delivery',
            icon: 'mods/simian-space/factory.svg',
            badgeZone: badge,
            selected: true,
            size: 'sm',
            tone: 'accent',
            tooltip: 'Delivery lane',
            onSelect: () => {},
          },
          {
            id: 'tab-carving',
            label: 'Carving',
            selected: false,
            size: 'md',
            tone: 'neutral',
            onSelect: () => {},
          },
          {
            id: 'tab-neutral-sel',
            label: 'Review',
            selected: true,
            tone: 'neutral',
            onSelect: () => {},
          },
        ],
      }),
    ).result;

    expect(row.kind).toBe('h_flex');
    expect(row.idName).toBe('bar-row');
    expect(lastCallArg(row, 'role')).toBe('tab_list');
    expect(lastCallArg(row, 'gap')).toBe(8);
    expect(row.calls.some((c) => c.method === 'flex_wrap')).toBe(true);
    expect(row.tooltipText).toBe('Branch tabs');
    expect(row.childNodes.length).toBe(3);

    const selectedSm = findById(row, 'tab-delivery') as RecordedNode;
    expect(lastCallArg(selectedSm, 'h')).toBe(26);
    expect(lastCallArg(selectedSm, 'text_size')).toBe(11.5);
    expect(lastCallArg(selectedSm, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(selectedSm, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(selectedSm, 'text_color')).toBe(t.cyan);
    expect(selectedSm.tooltipText).toBe('Delivery lane');
    expect(findById(selectedSm, 'tab-badge')).not.toBeNull();
    expect(collectText(selectedSm)).toEqual(['Delivery', '4']);

    const idleNeutralMd = findById(row, 'tab-carving') as RecordedNode;
    expect(lastCallArg(idleNeutralMd, 'h')).toBe(30);
    expect(lastCallArg(idleNeutralMd, 'text_size')).toBe(12);
    expect(lastCallArg(idleNeutralMd, 'bg')).toBe(t.panelBg);

    const selectedNeutral = findById(row, 'tab-neutral-sel') as RecordedNode;
    expect(lastCallArg(selectedNeutral, 'bg')).toBe(t.cardBg);
    expect(lastCallArg(selectedNeutral, 'border_color')).toBe(t.borderStrong);
    expect(lastCallArg(selectedNeutral, 'text_color')).toBe(t.text);
  });

  test('arranges stacked items in a two-column grid and mounts a lone trailing odd item directly on the grid', () => {
    const t = uiTokens();
    const grid = measureRender(() =>
      tabs(t, {
        id: 'bar-grid',
        gap: 4,
        columns: 2,
        items: [
          {
            id: 'nav-universe',
            label: 'Universe',
            icon: 'mods/simian-space/universe.svg',
            selected: true,
            orientation: 'stacked',
            size: 'sm',
            tooltip: 'Universe (1)',
            onSelect: () => {},
          },
          {
            id: 'nav-factories',
            label: 'Factories',
            selected: false,
            orientation: 'stacked',
            size: 'sm',
            onSelect: () => {},
          },
          {
            id: 'nav-agents',
            label: 'Agents',
            selected: false,
            orientation: 'stacked',
            size: 'md',
            onSelect: () => {},
          },
          {
            id: 'nav-events',
            label: 'Events',
            icon: 'mods/simian-space/replay.svg',
            selected: false,
            orientation: 'stacked',
            size: 'md',
            onSelect: () => {},
          },
          {
            id: 'nav-debug',
            label: 'Debug',
            selected: false,
            orientation: 'stacked',
            size: 'sm',
            onSelect: () => {},
          },
        ],
      }),
    ).result;

    expect(grid.kind).toBe('v_flex');
    expect(lastCallArg(grid, 'role')).toBe('tab_list');
    expect(grid.childNodes.length).toBe(3);
    expect(grid.childNodes[0]?.kind).toBe('h_flex');
    expect(grid.childNodes[0]?.childNodes.length).toBe(2);
    expect(grid.childNodes[1]?.kind).toBe('h_flex');
    expect(grid.childNodes[1]?.childNodes.length).toBe(2);
    // 5th odd item mounts directly on grid without an extra h_flex row wrapper
    expect(grid.childNodes[2]?.idName).toBe('nav-debug');
    expect(grid.childNodes[2]?.kind).toBe('v_flex');

    const smStacked = findById(grid, 'nav-universe') as RecordedNode;
    expect(lastCallArg(smStacked, 'py')).toBe(4);
    expect(lastCallArg(smStacked, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(smStacked, 'border_b')).toBe(1);
    expect(lastCallArg(smStacked, 'border_color')).toBe(t.cyan);
    expect(smStacked.tooltipText).toBe('Universe (1)');

    const mdStackedIdle = findById(grid, 'nav-events') as RecordedNode;
    expect(lastCallArg(mdStackedIdle, 'py')).toBe(6);
    expect(lastCallArg(mdStackedIdle, 'border')).toBe(1);
    expect(lastCallArg(mdStackedIdle, 'border_color')).toBe(t.transparent);
  });

  test('disabled omits click handler and pointer cursor, and focus attaches keyboard-focus-mark only when focused', () => {
    const t = uiTokens();
    let selectedCount = 0;

    for (const orientation of ['horizontal', 'stacked'] as const) {
      const { result } = measureRender(() =>
        tabs(t, {
          items: [
            {
              id: `tab-disabled-${orientation}`,
              label: 'Locked',
              selected: true,
              disabled: true,
              orientation,
              onSelect: () => {
                selectedCount += 1;
              },
            },
          ],
        }),
      );
      const trigger = findById(result, `tab-disabled-${orientation}`) as RecordedNode;
      expect(trigger.onClick).toBeNull();
      expect(trigger.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);
      expect(lastCallArg(trigger, 'opacity')).toBe(OPACITY.disabled);
    }
    expect(selectedCount).toBe(0);

    const unfocused = measureRender(() =>
      tabs(t, {
        items: [
          { id: 'tab-f', label: 'Agents', selected: false, focused: false, onSelect: () => {} },
        ],
      }),
    );
    const focused = measureRender(() =>
      tabs(t, {
        items: [
          {
            id: 'tab-f',
            label: 'Agents',
            selected: false,
            focused: true,
            role: 'button',
            onSelect: () => {},
          },
        ],
      }),
    );
    expect(findById(unfocused.result, 'keyboard-focus-mark')).toBeNull();
    expect(findById(focused.result, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(findById(focused.result, 'tab-f') as RecordedNode, 'role')).toBe('button');
    expect(focused.elements).toBeGreaterThan(unfocused.elements);
  });

  test('stops click propagation so nested tab trigger does not fire parent onClick', () => {
    const t = uiTokens();
    let parentClicks = 0;
    let tabClicks = 0;

    const { result } = measureRender(() => {
      const bar = tabs(t, {
        items: [
          {
            id: 'nested-tab',
            label: 'Tab',
            selected: false,
            onSelect: () => {
              tabClicks += 1;
            },
          },
        ],
      });
      const parent = div()
        .id('outer-host')
        .on_click(() => {
          parentClicks += 1;
        })
        .child(bar) as unknown as RecordedNode;
      return { parent, bar };
    });

    const trigger = findById(result.bar, 'nested-tab') as RecordedNode;
    const outcome = dispatchBubblingClick([result.parent, result.bar, trigger]);
    expect(outcome.stopped).toBe(true);
    expect(tabClicks).toBe(1);
    expect(parentClicks).toBe(0);
  });
});
