/**
 * Unit tests for `ui/toggle.ts` (`toggleChip`).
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
const { toggleChip } = await importMod<{
  toggleChip: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/toggle.ts');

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

describe('ui/toggle primitive', () => {
  test('renders active, size, focused, icon, badge, and tooltip combinations consistently', () => {
    const t = uiTokens();
    const flags = [false, true] as const;
    const sizes = ['md', 'sm'] as const;
    const icons = [null, 'mods/simian-space/activity.svg'] as const;
    const badges = [
      null,
      {
        id: 'b-1',
        text: '2',
        tone: 'gold',
      },
    ] as const;
    const tooltips = [undefined, 'Show activity'] as const;

    for (const active of flags) {
      for (const size of sizes) {
        for (const focused of flags) {
          for (const icon of icons) {
            for (const badge of badges) {
              for (const tooltip of tooltips) {
                const node = measureRender(() =>
                  toggleChip(t, {
                    id: 'chip-test',
                    label: 'Activity',
                    active,
                    size,
                    focused,
                    icon,
                    badge,
                    tooltip,
                    onClick: () => {},
                  }),
                ).result;
                expect(node.kind).toBe('h_flex');
                expect(node.idName).toBe('chip-test');
                expect(node.tooltipText).toBe(tooltip ?? null);
                expect(node.childNodes.some((c) => c.kind === 'svg')).toBe(icon !== null);
                const badgeNode = findById(node, 'b-1');
                expect(badgeNode !== null).toBe(badge !== null);
                if (badgeNode !== null) {
                  expect(lastCallArg(badgeNode, 'bg')).toBe(t.familyFill);
                  expect(lastCallArg(badgeNode, 'border_color')).toBe(t.familyHighlight);
                  expect(lastCallArg(badgeNode, 'text_color')).toBe(t.familyHighlight);
                }
                expect(findById(node, 'keyboard-focus-mark') !== null).toBe(focused);
                expect(captureHoverCalls(node).length).toBeGreaterThan(0);
              }
            }
          }
        }
      }
    }
  });

  test('without its label a chip keeps its name, and a second count stays in sight', () => {
    const t = uiTokens();
    const chip = (change: Record<string, unknown>) =>
      toggleChip(t, {
        id: 'chip',
        label: '2',
        active: true,
        icon: 'one.svg',
        second: { icon: 'two.svg', label: '1' },
        onClick: () => {},
        ...change,
      });
    expect(collectText(chip({}))).toEqual(['2', '1']);
    expect(lastCallArg(chip({}), 'accessibility_label')).toBeUndefined();
    const marks = chip({ iconOnly: true });
    expect(collectText(marks)).toEqual(['1']);
    expect(lastCallArg(marks, 'accessibility_label')).toBe('2 · 1');
    expect(lastCallArg(chip({ iconOnly: true, second: undefined }), 'accessibility_label')).toBe(
      '2',
    );
    // Without an icon the label is all there is.
    expect(collectText(chip({ iconOnly: true, icon: null }))).toEqual(['2', '1']);
  });

  test('supports tone, width, and disabled axes cleanly', () => {
    const t = uiTokens();
    const attention = measureRender(() =>
      toggleChip(t, {
        id: 'chip-attn',
        label: 'Alerts',
        active: true,
        tone: 'attention',
        width: 96,
        onClick: () => {},
      }),
    ).result;
    expect(lastCallArg(attention, 'bg')).toBe(t.blockedFill);
    expect(lastCallArg(attention, 'border_color')).toBe(t.blocked);
    expect(lastCallArg(attention, 'w')).toBe(96);

    let clicked = 0;
    const disabled = measureRender(() =>
      toggleChip(t, {
        id: 'chip-disabled',
        label: 'Locked',
        active: true,
        disabled: true,
        onClick: () => {
          clicked += 1;
        },
      }),
    ).result;
    expect(disabled.onClick).toBeNull();
    expect(lastCallArg(disabled, 'opacity')).toBe(OPACITY.disabled);
    expect(clicked).toBe(0);
  });

  test('stops click propagation so nested toggleChip does not fire parent onClick', () => {
    const t = uiTokens();
    let parentClicks = 0;
    let chipClicks = 0;

    const { result } = measureRender(() => {
      const chip = toggleChip(t, {
        id: 'nested-chip',
        label: 'All',
        active: true,
        onClick: () => {
          chipClicks += 1;
        },
      });
      const parent = div()
        .id('outer-strip')
        .on_click(() => {
          parentClicks += 1;
        })
        .child(chip) as unknown as RecordedNode;
      return { parent, chip };
    });

    const outcome = dispatchBubblingClick([result.parent, result.chip]);
    expect(outcome.stopped).toBe(true);
    expect(chipClicks).toBe(1);
    expect(parentClicks).toBe(0);
  });
});
