/**
 * Unit tests for `ui/breadcrumb.ts` (`breadcrumb`).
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
const { breadcrumb } = await importMod<{
  breadcrumb: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/breadcrumb.ts');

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

describe('ui/breadcrumb primitive', () => {
  test('renders ordered crumbs with default separator, truncation rules, and navigation role', () => {
    const t = uiTokens();
    const clicks: string[] = [];

    const { result } = measureRender(() =>
      breadcrumb(t, {
        id: 'trail-main',
        items: [
          { id: 'crumb-all', label: 'All', onClick: () => clicks.push('all') },
          {
            id: 'crumb-host',
            label: 'Alpha',
            tooltip: 'Host Alpha',
            onClick: () => clicks.push('host'),
          },
          { id: 'crumb-current', label: 'Planet One', current: true },
        ],
      }),
    );

    expect(result.idName).toBe('trail-main');
    expect(lastCallArg(result, 'role')).toBe('navigation');
    expect(lastCallArg(result, 'gap')).toBe(6);
    expect(lastCallArg(result, 'text_size')).toBe(12);
    expect(collectText(result)).toEqual(['All', '/', 'Alpha', '/', 'Planet One']);

    const first = findById(result, 'crumb-all');
    const second = findById(result, 'crumb-host');
    const current = findById(result, 'crumb-current');
    expect(first?.calls.some((c) => c.method === 'flex_none')).toBe(true);
    expect(second?.calls.some((c) => c.method === 'truncate')).toBe(true);
    expect(second?.tooltipText).toBe('Host Alpha');
    expect(current?.onClick).toBeNull();
    expect(current?.calls.some((c) => c.method === 'font_medium')).toBe(true);
    expect(lastCallArg(current as RecordedNode, 'text_color')).toBe(t.text);
  });

  test('supports sm size and custom separator glyph', () => {
    const t = uiTokens();
    const { result } = measureRender(() =>
      breadcrumb(t, {
        size: 'sm',
        separator: '>',
        tooltip: 'Location trail',
        items: [
          { id: 'c1', label: 'Root', onClick: () => {} },
          { id: 'c2', label: 'Leaf', current: true },
        ],
      }),
    );

    expect(lastCallArg(result, 'gap')).toBe(4);
    expect(lastCallArg(result, 'text_size')).toBe(11.5);
    expect(result.tooltipText).toBe('Location trail');
    expect(collectText(result)).toEqual(['Root', '>', 'Leaf']);
  });

  test('disabled crumb omits click handler and cursor and applies disabled opacity', () => {
    const t = uiTokens();
    let clicked = 0;

    const { result } = measureRender(() =>
      breadcrumb(t, {
        items: [
          {
            id: 'crumb-locked',
            label: 'Unavailable',
            disabled: true,
            onClick: () => {
              clicked += 1;
            },
          },
          { id: 'crumb-static', label: 'Static' },
        ],
      }),
    );

    const locked = findById(result, 'crumb-locked');
    expect(locked?.onClick).toBeNull();
    expect(locked?.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);
    expect(lastCallArg(locked as RecordedNode, 'opacity')).toBe(OPACITY.disabled);
    expect(lastCallArg(locked as RecordedNode, 'text_color')).toBe(t.textDim);

    const staticItem = findById(result, 'crumb-static');
    expect(staticItem?.onClick).toBeNull();
    expect(clicked).toBe(0);
  });

  test('attaches keyboard-focus-mark with link role when focused and adds zero elements unfocused', () => {
    const t = uiTokens();
    const unfocused = measureRender(() =>
      breadcrumb(t, {
        items: [{ id: 'c-focus', label: 'All', focused: false, onClick: () => {} }],
      }),
    );
    const focused = measureRender(() =>
      breadcrumb(t, {
        items: [{ id: 'c-focus', label: 'All', focused: true, onClick: () => {} }],
      }),
    );

    expect(findById(unfocused.result, 'keyboard-focus-mark')).toBeNull();
    expect(findById(focused.result, 'keyboard-focus-mark')).not.toBeNull();
    const focusedItem = findById(focused.result, 'c-focus');
    expect(lastCallArg(focusedItem as RecordedNode, 'role')).toBe('link');
    expect(focused.elements).toBeGreaterThan(unfocused.elements);
  });

  test('stops click propagation so clicking a crumb does not fire parent onClick', () => {
    const t = uiTokens();
    let parentClicks = 0;
    let crumbClicks = 0;

    const { result } = measureRender(() => {
      const trail = breadcrumb(t, {
        items: [
          {
            id: 'crumb-inner',
            label: 'All',
            onClick: () => {
              crumbClicks += 1;
            },
          },
        ],
      });
      const parent = div()
        .id('outer-header')
        .on_click(() => {
          parentClicks += 1;
        })
        .child(trail) as unknown as RecordedNode;
      return { parent, trail };
    });

    const crumbNode = findById(result.trail, 'crumb-inner');
    expect(crumbNode).not.toBeNull();
    const outcome = dispatchBubblingClick([result.parent, result.trail, crumbNode as RecordedNode]);
    expect(outcome.stopped).toBe(true);
    expect(crumbClicks).toBe(1);
    expect(parentClicks).toBe(0);
  });
});
