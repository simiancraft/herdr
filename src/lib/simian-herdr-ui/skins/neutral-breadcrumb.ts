/**
 * Neutral default skin rules for the `breadcrumb` component.
 *
 * Uses `KitTokens` exclusively: plate surfaces with soft secondary ink on
 * ancestor links, 12px muted chevron dividers with a 4px gap, foreground ink
 * on the current subject without a trailing chevron, warm inset focus framing
 * on a single focused link, disabled ink preserving label text, and compact or
 * regular density hit targets.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/**
 * Builds the neutral skin part table for `breadcrumb`.
 */
export function buildNeutralBreadcrumbSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };

  return {
    root: {
      base: {
        width: 'full',
        minHeight: t.density.regular.hitH,
        alignItems: 'center',
        overflowHidden: true,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
        },
        regular: {
          minHeight: t.density.regular.hitH,
        },
      },
    },
    list: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        gap: t.space.s4,
        alignItems: 'center',
        overflowHidden: true,
      },
    },
    item: {
      base: {
        minWidth: t.space.s0,
        gap: t.space.s4,
        alignItems: 'center',
        flexShrink: t.space.s1,
      },
      variants: {
        current: {
          flexShrink: t.space.s0,
        },
        ellipsis: {
          flexShrink: t.space.s0,
        },
      },
    },
    link: {
      base: {
        position: 'relative',
        minWidth: t.space.s0,
        minHeight: t.density.regular.hitH,
        padding: { x: t.space.s6, y: t.space.s2 },
        alignItems: 'center',
        bg: t.colors.plate,
        radius: t.radius.xs,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        truncate: 'end',
        overflowHidden: true,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.press,
          textColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.space.s4, y: t.space.s1 },
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.space.s6, y: t.space.s2 },
        },
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    ellipsis: {
      base: {
        minHeight: t.density.regular.hitH,
        padding: { x: t.space.s4, y: t.space.s2 },
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: t.space.s0,
        bg: t.colors.plate,
        radius: t.radius.xs,
        textColor: t.colors.muted,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'default',
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.space.s4, y: t.space.s1 },
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.space.s4, y: t.space.s2 },
        },
      },
    },
    divider: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.muted,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
    },
    current: {
      base: {
        minHeight: t.density.regular.hitH,
        padding: { x: t.space.s6, y: t.space.s2 },
        alignItems: 'center',
        flexShrink: t.space.s0,
        bg: t.colors.plate,
        radius: t.radius.xs,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.space.s4, y: t.space.s1 },
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.space.s6, y: t.space.s2 },
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
  };
}
