import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function scrollArea(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { compact, regular },
  } = t;
  const reserve = (edge: number) => ({
    padding: { top: s.s6, left: s.s8, right: edge, bottom: edge },
  });
  const square = (size: number) => ({ width: size, height: size });
  const reveal = { bg: c.well };
  return {
    root: {
      base: { position: 'relative', width: 'full', minWidth: 0, overflowHidden: true, bg: c.plate },
      variants: { horizontal: { width: 'auto' } },
    },
    viewport: {
      base: {
        ...reserve(regular.rowInsetX),
        width: 'full',
        overflowHidden: true,
        textColor: c.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      densities: { compact: reserve(compact.rowInsetX) },
      states: {
        focused: { focusRing: { ...frame(t), inset: 0 } },
        disabled: { cursor: 'not-allowed' },
      },
    },
    content: {
      base: { width: 'full', flexShrink: 0, gap: s.s4 },
      variants: { horizontal: { width: 'auto' } },
    },
    rail: {
      base: {
        ...square(regular.rowInsetX),
        position: 'absolute',
        inset: { right: 0, bottom: 0 },
        bg: c.transparent,
        overflowHidden: true,
      },
      densities: { compact: square(compact.rowInsetX) },
      variants: { vertical: { height: 'full' }, horizontal: { width: 'full' } },
      states: { highlighted: reveal, active: reveal, disabled: { bg: c.transparent } },
    },
    // The renderer supplies length and offset on the scrolling axis.
    thumb: {
      base: { ...square(s.s6), position: 'absolute', bg: c.edge, radius: t.radius.pill },
      densities: { compact: square(s.s4) },
      variants: { vertical: { inset: { left: s.s3 } }, horizontal: { inset: { top: s.s3 } } },
      states: {
        highlighted: { bg: c.foreground },
        active: { bg: c.accent },
        disabled: { bg: c.disabled },
      },
    },
    spinner: {
      base: { ...pending(t).base, position: 'absolute', inset: { top: s.s4, right: s.s16 } },
    },
  };
}
