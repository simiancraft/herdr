import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { SPACE } from './tokens.ts';

export type SplitSpace = 'none' | 'xs' | 'sm' | 'md' | 'lg';
export type SplitAlign = 'start' | 'center' | 'end' | 'stretch';

export interface SplitOptions {
  id?: string | undefined;
  leadingZone?: NativeElement | null | undefined;
  mainZone: NativeElement;
  trailingZone?: NativeElement | null | undefined;
  gap?: SplitSpace | undefined;
  align?: SplitAlign | undefined;
  fill?: boolean | undefined;
}

/** Horizontal zone arranger with optional leading and trailing slots around a flexible main zone. */
export function split(options: SplitOptions): NativeElement {
  const gap: SplitSpace = options.gap ?? 'none';
  const align: SplitAlign = options.align ?? 'stretch';
  const fill = options.fill === true;

  let el = SPLIT_ALIGN_APPLY[align](h_flex().w_full());
  if (options.id !== undefined) {
    el = el.id(options.id);
  }
  if (fill) {
    el = el.flex_1().min_h(SPACE.s0);
  }

  const gapPx = SPLIT_SPACE_PX[gap];
  if (gapPx > SPACE.s0) {
    el = el.gap(gapPx);
  }

  if (options.leadingZone !== null && options.leadingZone !== undefined) {
    el = el.child(options.leadingZone);
  }

  const mainWrapper = v_flex().flex_1().min_w(SPACE.s0);
  if (fill) {
    mainWrapper.h_full();
  }
  el = el.child(mainWrapper.child(options.mainZone));

  if (options.trailingZone !== null && options.trailingZone !== undefined) {
    el = el.child(options.trailingZone);
  }

  return el;
}

const SPLIT_SPACE_PX: Record<SplitSpace, number> = {
  none: SPACE.s0,
  xs: SPACE.s4,
  sm: SPACE.s8,
  md: SPACE.s12,
  lg: SPACE.s16,
};

const SPLIT_ALIGN_APPLY: Record<SplitAlign, (el: NativeElement) => NativeElement> = {
  start: (el) => el.items_start(),
  center: (el) => el.items_center(),
  end: (el) => el.items_end(),
  stretch: (el) => el.items_stretch(),
};
