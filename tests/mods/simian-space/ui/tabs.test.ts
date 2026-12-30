/**
 * Unit tests for `ui/tabs.ts` (`tabsBar`).
 */

import { describe, expect, test } from 'bun:test';
import {
  importMod,
  installKitStandin,
  lastCallArg,
  measureRender,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { tabTrigger } = await importMod<{
  tabTrigger: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/tab-trigger.ts');
const { tabsBar } = await importMod<{
  tabsBar: (options: Record<string, unknown>) => RecordedNode;
}>('ui/tabs.ts');

describe('ui/tabs primitive', () => {
  test('arranges tabZones in a single horizontal row with tab_list role, wrap, and tooltip', () => {
    const t = uiTokens();
    const triggers = ['a', 'b', 'c', 'd'].map((id) =>
      tabTrigger(t, {
        id: `t-${id}`,
        label: id.toUpperCase(),
        selected: id === 'a',
        onSelect: () => {},
      }),
    );

    const row = measureRender(() =>
      tabsBar({ id: 'bar-row', tabZones: triggers, gap: 8, wrap: true, tooltip: 'Branch tabs' }),
    ).result;
    expect(row.kind).toBe('h_flex');
    expect(row.idName).toBe('bar-row');
    expect(lastCallArg(row, 'role')).toBe('tab_list');
    expect(lastCallArg(row, 'gap')).toBe(8);
    expect(row.calls.some((c) => c.method === 'flex_wrap')).toBe(true);
    expect(row.tooltipText).toBe('Branch tabs');
    expect(row.childNodes.length).toBe(4);
  });

  test('arranges tabZones in a two-column grid when columns is 2', () => {
    const t = uiTokens();
    const triggers = ['a', 'b', 'c', 'd'].map((id) =>
      tabTrigger(t, {
        id: `t-${id}`,
        label: id.toUpperCase(),
        selected: id === 'a',
        orientation: 'stacked',
        onSelect: () => {},
      }),
    );

    const grid = measureRender(() =>
      tabsBar({ id: 'bar-grid', tabZones: triggers, gap: 4, columns: 2 }),
    ).result;
    expect(grid.kind).toBe('v_flex');
    expect(lastCallArg(grid, 'role')).toBe('tab_list');
    expect(grid.childNodes.length).toBe(2);
    expect(grid.childNodes[0]?.childNodes.length).toBe(2);
    expect(grid.childNodes[1]?.childNodes.length).toBe(2);
  });
});
