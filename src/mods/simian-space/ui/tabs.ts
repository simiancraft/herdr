/**
 * Domain-free tab bar container arranging pre-built tab trigger zones in a
 * single row or two-column grid.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { SPACE } from './tokens.ts';
import { withTooltip } from './tooltip.ts';

export interface TabsBarOptions {
  id?: string;
  tabZones: readonly NativeElement[];
  gap?: number;
  wrap?: boolean;
  columns?: 'auto' | 2;
  fullWidth?: boolean;
  tooltip?: string;
}

/**
 * Container arranging pre-built tab trigger zones in a single row or two-column grid.
 */
export function tabsBar(options: TabsBarOptions): NativeElement {
  const gap = options.gap ?? SPACE.s6;
  const fullWidth = options.fullWidth !== false;

  if (options.columns === 2) {
    const grid = v_flex().role('tab_list').gap(gap);
    if (options.id !== undefined) {
      grid.id(options.id);
    }
    if (fullWidth) {
      grid.w_full();
    }
    withTooltip(grid, options.tooltip);

    for (let i = 0; i < options.tabZones.length; i += 2) {
      const row = h_flex().gap(gap);
      if (fullWidth) {
        row.w_full();
      }
      const first = options.tabZones[i];
      const second = options.tabZones[i + 1];
      if (first !== undefined) row.child(first);
      if (second !== undefined) row.child(second);
      grid.child(row);
    }
    return grid;
  }

  const row = h_flex().role('tab_list').items_center().gap(gap);
  if (options.id !== undefined) {
    row.id(options.id);
  }
  if (fullWidth) {
    row.w_full();
  }
  if (options.wrap === true) {
    row.flex_wrap();
  }
  withTooltip(row, options.tooltip);
  row.children([...options.tabZones]);
  return row;
}
