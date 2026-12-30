import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { SPACE } from './tokens.ts';

export type StackSpace = 'none' | 'xs' | 'sm' | 'md' | 'lg';
export type StackAlign = 'start' | 'center' | 'end' | 'stretch';

export interface StackOptions {
  id?: string | undefined;
  zones: readonly (NativeElement | null | undefined)[];
  gap?: StackSpace | undefined;
  padding?: StackSpace | undefined;
  align?: StackAlign | undefined;
  fill?: boolean | undefined;
}

/** Vertical zone arranger that omits null and undefined entries. */
export function stack(options: StackOptions): NativeElement {
  const gap: StackSpace = options.gap ?? 'none';
  const padding: StackSpace = options.padding ?? 'none';
  const fill = options.fill === true;

  let el = v_flex().w_full();
  if (options.id !== undefined) {
    el = el.id(options.id);
  }
  if (fill) {
    el = el.flex_1().min_h(SPACE.s0);
  }
  if (options.align !== undefined) {
    el = STACK_ALIGN_APPLY[options.align](el);
  }

  const paddingPx = STACK_SPACE_PX[padding];
  if (paddingPx > SPACE.s0) {
    el = el.p(paddingPx);
  }

  const gapPx = STACK_SPACE_PX[gap];
  if (gapPx > SPACE.s0) {
    el = el.gap(gapPx);
  }

  for (const zone of options.zones) {
    if (zone !== null && zone !== undefined) {
      el = el.child(zone);
    }
  }

  return el;
}

const STACK_SPACE_PX: Record<StackSpace, number> = {
  none: SPACE.s0,
  xs: SPACE.s4,
  sm: SPACE.s8,
  md: SPACE.s12,
  lg: SPACE.s16,
};

const STACK_ALIGN_APPLY: Record<StackAlign, (el: NativeElement) => NativeElement> = {
  start: (el) => el.items_start(),
  center: (el) => el.items_center(),
  end: (el) => el.items_end(),
  stretch: (el) => el.items_stretch(),
};
