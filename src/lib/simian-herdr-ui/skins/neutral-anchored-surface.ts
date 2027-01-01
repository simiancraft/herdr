import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/**
 * What the neutral skin draws the same where a button opens a surface beside it: the button at
 * rest, and the gap to the surface on each side.
 */
export function neutralAnchoredSurface(t: KitTokens) {
  return {
    trigger: {
      base: {
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.borderStrong,
        },
        active: {
          bg: t.colors.selected,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
          gap: t.space.s4,
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
          gap: t.space.s6,
        },
      },
    },
    surface: {
      variants: {
        bottom_left: { margin: { top: t.space.s4 } },
        bottom_right: { margin: { top: t.space.s4 } },
        bottom_center: { margin: { top: t.space.s4 } },
        top_left: { margin: { bottom: t.space.s4 } },
        top_right: { margin: { bottom: t.space.s4 } },
        top_center: { margin: { bottom: t.space.s4 } },
        left_center: { margin: { right: t.space.s4 } },
        right_center: { margin: { left: t.space.s4 } },
      },
    },
  } satisfies ComponentSkinParts;
}
