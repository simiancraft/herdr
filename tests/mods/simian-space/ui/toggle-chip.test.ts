/**
 * Unit tests for `ui/toggle-chip.ts` (`toggleChip`).
 */

import { describe, expect, test } from 'bun:test';
import {
  findById,
  importMod,
  installKitStandin,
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
const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { toggleChip } = await importMod<{
  toggleChip: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/toggle-chip.ts');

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

function captureHoverCalls(node: RecordedNode): Array<{ method: string; args: unknown[] }> {
  const hoverEntry = [...node.calls].reverse().find((c) => c.method === 'hover');
  if (hoverEntry === undefined || typeof hoverEntry.args[0] !== 'function') return [];
  const fn = hoverEntry.args[0] as (probe: unknown) => unknown;
  const calls: Array<{ method: string; args: unknown[] }> = [];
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

function normalizeNode(node: RecordedNode): Record<string, unknown> {
  return {
    kind: node.kind,
    srcPath: node.srcPath,
    idName: node.idName,
    isAbsolute: node.isAbsolute,
    texts: node.texts,
    tooltipText: node.tooltipText,
    hasOnClick: node.onClick !== null,
    calls: node.calls.map((c) =>
      c.method === 'hover'
        ? { method: 'hover', args: [captureHoverCalls(node)] }
        : { method: c.method, args: c.args },
    ),
    childNodes: node.childNodes.map(normalizeNode),
  };
}

describe('ui/toggle-chip primitive', () => {
  test('renders active, compact, focused, icon, badge, and tooltip combinations consistently', () => {
    const t = uiTokens();
    const flags = [false, true] as const;
    const icons = [null, 'mods/simian-space/activity.svg'] as const;
    const badges = [
      null,
      {
        id: 'b-1',
        text: '2',
        color: t.familyHighlight ?? '#f5d26b',
        fill: t.familyFill ?? '#f5d26b26',
        border: t.familyHighlight ?? '#f5d26b',
      },
    ] as const;
    const tooltips = [undefined, 'Show activity'] as const;

    for (const active of flags) {
      for (const compact of flags) {
        for (const focused of flags) {
          for (const icon of icons) {
            for (const badge of badges) {
              for (const tooltip of tooltips) {
                const opts = {
                  id: 'chip-test',
                  label: 'Activity',
                  active,
                  compact,
                  focused,
                  icon,
                  badge,
                  tooltip,
                  onClick: () => {},
                };
                const node = measureRender(() => toggleChip(t, opts)).result;
                expect(node.idName).toBe('chip-test');
                expect(node.tooltipText).toBe(tooltip ?? null);
                expect(node.childNodes.some((c) => c.kind === 'svg')).toBe(icon !== null);
                expect(findById(node, 'b-1') !== null).toBe(badge !== null);
                expect(findById(node, 'keyboard-focus-mark') !== null).toBe(focused);
                expect(captureHoverCalls(node).length).toBeGreaterThan(0);
                expect(normalizeNode(node).kind).toBe('h_flex');
              }
            }
          }
        }
      }
    }
  });

  test('attaches keyboard-focus-mark when focused and adds zero elements unfocused', () => {
    const t = uiTokens();
    const unfocused = measureRender(() =>
      toggleChip(t, {
        id: 'chip-f',
        label: 'Scan',
        active: false,
        focused: false,
        onClick: () => {},
      }),
    );
    const focused = measureRender(() =>
      toggleChip(t, {
        id: 'chip-f',
        label: 'Scan',
        active: false,
        focused: true,
        onClick: () => {},
      }),
    );

    expect(findById(unfocused.result, 'keyboard-focus-mark')).toBeNull();
    expect(findById(focused.result, 'keyboard-focus-mark')).not.toBeNull();
    expect(focused.elements).toBeGreaterThan(unfocused.elements);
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
