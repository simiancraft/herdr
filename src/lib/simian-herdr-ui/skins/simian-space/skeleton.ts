import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';

export function skeleton(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { compact, regular },
  } = t;
  const image = (size: number) => ({ width: size, height: size });
  const line = { truncate: true, lineHeight: t.lineHeight.sm };
  const band = (width: number, height: number) => ({ bg: c.rule, width, height });
  return {
    root: {
      base: {
        width: 'full',
        minWidth: 0,
        flexShrink: 1,
        height: regular.rowH + s.s8,
        padding: { x: regular.rowInsetX },
        alignItems: 'center',
        gap: s.s8,
        bg: c.plate,
      },
      densities: {
        compact: { height: compact.rowH + s.s8, padding: { x: compact.rowInsetX }, gap: s.s6 },
      },
      variants: { card: { height: regular.rowH + s.s20, gap: s.s12 } },
    },
    image: {
      base: {
        ...image(regular.discSize),
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: c.accent,
        textSize: t.fontSize.title,
      },
      densities: { compact: image(compact.discSize) },
      states: { busy: { bg: c.rule } },
    },
    title: {
      base: { ...line, textSize: t.fontSize.sm, textColor: c.foreground },
      states: { busy: band(3 * s.s32 + s.s24, s.s12) },
    },
    value: {
      base: { ...line, textSize: t.fontSize.xs, textColor: c.soft },
      states: { busy: band(2 * s.s32 + s.s8, s.s8) },
    },
    empty: { base: { ...line, textSize: t.fontSize.sm, textColor: c.muted } },
  };
}
