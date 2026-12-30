import { v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { separator } from './separator.ts';
import type { UiTokens } from './tokens.ts';
import { RULE, SPACE } from './tokens.ts';

export type FrameSurface = 'none' | 'canvas' | 'panel' | 'dense' | 'card';
export type FrameBorder = 'none' | 'all' | 'left' | 'right' | 'top' | 'bottom';
export type FrameBorderTone = 'hairline' | 'strong';

export interface FrameOptions {
  id?: string | undefined;
  headerZone?: NativeElement | null | undefined;
  bodyZone: NativeElement;
  footerZone?: NativeElement | null | undefined;
  surface?: FrameSurface | undefined;
  border?: FrameBorder | undefined;
  borderTone?: FrameBorderTone | undefined;
  dividers?: boolean | undefined;
  fill?: boolean | undefined;
  width?: number | undefined;
  height?: number | undefined;
}

/** Bounded vertical container arranging optional header, flexible body, and optional footer zones. */
export function frame(t: UiTokens, options: FrameOptions): NativeElement {
  const surface: FrameSurface = options.surface ?? 'dense';
  const border: FrameBorder = options.border ?? 'none';
  const borderTone: FrameBorderTone = options.borderTone ?? 'hairline';
  const dividers = options.dividers ?? true;
  const fill = options.fill === true;
  const boundedHeight = fill || options.height !== undefined;

  let el = v_flex();
  if (options.id !== undefined) {
    el = el.id(options.id);
  }

  if (options.width !== undefined) {
    el = el.w(options.width).flex_none();
  } else {
    el = el.w_full();
  }

  if (options.height !== undefined) {
    el = el.h(options.height).flex_none();
  } else if (fill) {
    el = el.h_full().min_h(SPACE.s0);
  }

  const bgFn = FRAME_SURFACE_BG[surface];
  if (bgFn !== null) {
    el = el.bg(bgFn(t));
  }

  el = FRAME_BORDER_APPLY[border](el, FRAME_BORDER_COLOR[borderTone](t));

  const headerZone = options.headerZone ?? null;
  const footerZone = options.footerZone ?? null;

  if (headerZone !== null) {
    el = el.child(headerZone);
    if (dividers) {
      el = el.child(separator(t));
    }
  }

  if (boundedHeight) {
    el = el.child(v_flex().w_full().flex_1().min_h(SPACE.s0).child(options.bodyZone));
  } else {
    el = el.child(options.bodyZone);
  }

  if (footerZone !== null) {
    if (dividers) {
      el = el.child(separator(t));
    }
    el = el.child(footerZone);
  }

  return el;
}

const FRAME_SURFACE_BG: Record<FrameSurface, ((t: UiTokens) => Color) | null> = {
  none: null,
  canvas: (t) => t.canvasBg,
  panel: (t) => t.panelBg,
  dense: (t) => t.panelDenseBg,
  card: (t) => t.cardBg,
};

const FRAME_BORDER_APPLY: Record<FrameBorder, (el: NativeElement, color: Color) => NativeElement> =
  {
    none: (el) => el,
    all: (el, color) => el.border(RULE.hairline).border_color(color),
    left: (el, color) => el.border_l(RULE.hairline).border_color(color),
    right: (el, color) => el.border_r(RULE.hairline).border_color(color),
    top: (el, color) => el.border_t(RULE.hairline).border_color(color),
    bottom: (el, color) => el.border_b(RULE.hairline).border_color(color),
  };

const FRAME_BORDER_COLOR: Record<FrameBorderTone, (t: UiTokens) => Color> = {
  hairline: (t) => t.hairline,
  strong: (t) => t.borderStrong,
};
