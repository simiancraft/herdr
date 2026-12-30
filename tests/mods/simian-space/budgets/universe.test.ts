/**
 * Render budget ledger for Universe views, Demo dock (`ui/demo/*`), and stand-in metering pins.
 * See `harness.ts` for ledger and ceiling policy (ceilings are raised only on deliberate budget review).
 */

import { describe, expect, test } from 'bun:test';
import { herdrMock, measureRender, resetHerdrMock } from '../kit-standin.ts';
import { type ChainableNode, div, noop, registerBudgetSuite, v_virtual_list } from './harness.ts';
import { UNIVERSE_BUDGETS } from './scenes.ts';

describe('kit stand-in render metering', () => {
  test('counts every proxy method call including early-return handlers as host calls', () => {
    const measured = measureRender(() =>
      div()
        .id('root')
        .absolute()
        .tooltip('tip')
        .on_click(noop)
        .on_scroll_wheel(noop)
        .when(true, (el: ChainableNode) => el.child(div().id('nested').child('hi')))
        .when_some('val', (el: ChainableNode) => el.children([div()])),
    );
    expect(measured.elements).toBe(3);
    expect(measured.hostCalls).toBe(11);
  });

  test('v_virtual_list renders only viewport + overscan rows when virtualViewport is set', () => {
    let renderedCount = 0;
    const bounded = measureRender(
      () =>
        v_virtual_list(
          'vl-bounded',
          100,
          50,
          (i) => `k-${i}`,
          (range) => {
            renderedCount = range.end - range.start;
            return Array.from({ length: renderedCount }, () => div());
          },
        ),
      { virtualViewport: { height: 200, overscan: 2 } },
    );
    expect(renderedCount).toBe(6);
    expect(bounded.elements).toBe(7);

    let defaultCount = 0;
    measureRender(() =>
      v_virtual_list(
        'vl-default',
        100,
        50,
        (i) => `k-${i}`,
        (range) => {
          defaultCount = range.end - range.start;
          return [];
        },
      ),
    );
    expect(defaultCount).toBe(50);
  });

  test('measureRender isolates globalThis.window.paint_path and herdrMock, then restores both', () => {
    const g = globalThis as Record<string, unknown>;
    const foreignWindow = { paint_path: () => ({ kind: 'foreign' }) };
    const prevWindow = g.window;
    g.window = foreignWindow;
    const customTheme = () => ({ working: '#112233' });
    herdrMock.theme = customTheme;
    try {
      let themeInside: Record<string, string> = {};
      const measured = measureRender(() => {
        themeInside = herdrMock.theme();
        return (g.window as { paint_path: (p: unknown, c: string) => unknown }).paint_path(
          {},
          '#fff',
        );
      });
      // Must count paint_path against THIS stand-in even when a foreign window was installed earlier
      expect(measured.elements).toBe(1);
      expect(measured.hostCalls).toBe(1);
      expect(themeInside).toEqual({});
      // Previous window and herdrMock must be restored after measureRender exits
      expect(g.window).toBe(foreignWindow);
      expect(herdrMock.theme).toBe(customTheme);
    } finally {
      g.window = prevWindow;
      resetHerdrMock();
    }
  });
});

registerBudgetSuite('render budgets: universe & demo', UNIVERSE_BUDGETS);
