/**
 * Unit tests for `ui/action-button.ts` (`actionButton`).
 */

import { describe, expect, test } from 'bun:test';
import {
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
const { actionButton } = await importMod<{
  actionButton: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/action-button.ts');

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

describe('ui/action-button primitive', () => {
  test('renders consistent height, colors, hover, icon, and tooltip across option combinations', () => {
    const t = uiTokens();
    const icons = [undefined, 'mods/simian-space/focus.svg'] as const;
    const flags = [false, true] as const;
    const tooltips = [undefined, 'Inspect terminal'] as const;

    for (const icon of icons) {
      for (const active of flags) {
        for (const danger of flags) {
          for (const disabled of flags) {
            for (const tooltip of tooltips) {
              const opts = {
                id: 'act-test',
                label: 'Assist',
                icon,
                active,
                danger,
                disabled,
                tooltip,
                onClick: () => {},
              };
              const node = measureRender(() => actionButton(t, opts)).result;
              expect(node.idName).toBe('act-test');
              expect(lastCallArg(node, 'h')).toBe(icon !== undefined ? 32 : 30);
              expect(node.tooltipText).toBe(tooltip ?? null);
              expect(node.onClick !== null).toBe(!disabled);
              expect(node.childNodes.some((c) => c.kind === 'svg')).toBe(icon !== undefined);
              if (!disabled) {
                expect(captureHoverCalls(node).length).toBeGreaterThan(0);
              }
              expect(normalizeNode(node).kind).toBe('h_flex');
            }
          }
        }
      }
    }
  });

  test('disabled omits click handler and applies slot-specific disabled opacity', () => {
    const t = uiTokens();
    const textDisabled = measureRender(() =>
      actionButton(t, { id: 'act-text-dis', label: 'Save', disabled: true, onClick: () => {} }),
    ).result;
    expect(textDisabled.onClick).toBeNull();
    expect(lastCallArg(textDisabled, 'opacity')).toBe(OPACITY.disabledText);

    const iconDisabled = measureRender(() =>
      actionButton(t, {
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

  test('attaches keyboard-focus-mark when focused and adds zero elements unfocused', () => {
    const t = uiTokens();
    const unfocused = measureRender(() =>
      actionButton(t, { id: 'act-f', label: 'Open', focused: false, onClick: () => {} }),
    );
    const focused = measureRender(() =>
      actionButton(t, { id: 'act-f', label: 'Open', focused: true, onClick: () => {} }),
    );

    expect(findById(unfocused.result, 'keyboard-focus-mark')).toBeNull();
    expect(findById(focused.result, 'keyboard-focus-mark')).not.toBeNull();
    expect(lastCallArg(focused.result, 'role')).toBe('button');
    expect(focused.elements).toBeGreaterThan(unfocused.elements);
  });

  test('stops click propagation so nested actionButton does not fire parent onClick', () => {
    const t = uiTokens();
    let parentClicks = 0;
    let actionClicks = 0;

    const { result } = measureRender(() => {
      const btn = actionButton(t, {
        id: 'nested-action-btn',
        label: 'Retry',
        onClick: () => {
          actionClicks += 1;
        },
      });
      const parent = div()
        .id('outer-card')
        .on_click(() => {
          parentClicks += 1;
        })
        .child(btn) as unknown as RecordedNode;
      return { parent, btn };
    });

    const outcome = dispatchBubblingClick([result.parent, result.btn]);
    expect(outcome.stopped).toBe(true);
    expect(actionClicks).toBe(1);
    expect(parentClicks).toBe(0);
  });
});
