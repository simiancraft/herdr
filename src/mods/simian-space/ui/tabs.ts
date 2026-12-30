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
  alignCenter?: boolean;
  role?: 'tab_list' | null;
  tooltip?: string;
}

/**
 * Container arranging pre-built tab trigger zones in a single row or two-column grid.
 */
export function tabsBar(options: TabsBarOptions): NativeElement {
  const gap = options.gap ?? SPACE.s6;
  const fullWidth = options.fullWidth !== false;

  if (options.columns === 2) {
    const grid = v_flex();
    if (options.role !== null) {
      grid.role(options.role ?? 'tab_list');
    }
    if (options.id !== undefined) {
      grid.id(options.id);
    }
    if (fullWidth) {
      grid.w_full();
    }
    grid.gap(gap);
    withTooltip(grid, options.tooltip);

    for (let i = 0; i < options.tabZones.length; i += 2) {
      const slice = options.tabZones.slice(i, i + 2);
      if (slice.length === 1) {
        const lone = slice[0];
        if (lone !== undefined) {
          grid.child(lone);
        }
        continue;
      }
      const row = h_flex();
      if (fullWidth) {
        row.w_full();
      }
      row.gap(gap);
      row.children(slice);
      grid.child(row);
    }
    return grid;
  }

  const row = h_flex();
  if (options.role !== null) {
    row.role(options.role ?? 'tab_list');
  }
  if (options.id !== undefined) {
    row.id(options.id);
  }
  if (fullWidth) {
    row.w_full();
  }
  if (options.alignCenter !== false) {
    row.items_center();
  }
  row.gap(gap);
  if (options.wrap === true) {
    row.flex_wrap();
  }
  withTooltip(row, options.tooltip);
  row.children([...options.tabZones]);
  return row;
}
