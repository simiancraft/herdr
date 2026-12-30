import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { sectionEyebrow } from './eyebrow.ts';
import type { UiTokens } from './tokens.ts';
import { SPACE } from './tokens.ts';

export type SectionGap = 'none' | 'xs' | 'sm' | 'md' | 'lg';

export interface SectionOptions {
  title: string;
  trailingZone?: string | NativeElement | undefined;
  contentZone: NativeElement | readonly NativeElement[];
  gap?: SectionGap | undefined;
  id?: string | undefined;
}

const SECTION_GAP_PX: Record<SectionGap, number> = {
  none: SPACE.s0,
  xs: SPACE.s4,
  sm: SPACE.s6,
  md: SPACE.s8,
  lg: SPACE.s12,
};

/**
 * Titled vertical section pairing an uppercase eyebrow heading with a named content zone.
 */
export function section(t: UiTokens, options: SectionOptions): NativeElement {
  const gap = SECTION_GAP_PX[options.gap ?? 'sm'];
  let root = v_flex().w_full().gap(gap);
  if (options.id !== undefined) root = root.id(options.id);

  root = root.child(sectionEyebrow(t, options.title, options.trailingZone));

  if (Array.isArray(options.contentZone)) {
    return root.children(options.contentZone);
  }
  return root.child(options.contentZone as NativeElement);
}
