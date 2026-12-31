/**
 * Neutral default skin rules for the `navigation-menu` component.
 *
 * Uses `KitTokens` exclusively: a distinct 2px cyan bottom edge rule in
 * horizontal orientation and left edge rule in vertical orientation on the
 * committed current location (`selected`), a subtle raised open plate state
 * distinct from the current location, warm inset keyboard focus framing, and
 * compact or regular density geometry.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const NAV_VIEWPORT_MIN_WIDTH_COMPACT = 216;
const NAV_VIEWPORT_MIN_WIDTH_REGULAR = 248;

/** Builds the neutral skin part table for `navigation-menu`. */
export function buildNeutralNavigationMenuSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildNavFocusRing(t);
  const destinationRule = buildDestinationRule(t, focusRing);

  return {
    root: {
      base: {
        width: 'full',
        bg: t.colors.glass,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      variants: {
        vertical: {
          width: 'full',
          padding: { x: t.space.s4, y: t.space.s6 },
          borderWidth: { bottom: t.stroke.none, right: t.stroke.hairline },
          borderColor: t.colors.rule,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    list: {
      base: {
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX },
        gap: t.space.s4,
        alignItems: 'center',
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.rowInsetX },
          gap: t.space.s2,
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX },
          gap: t.space.s4,
        },
      },
      variants: {
        vertical: {
          minHeight: t.space.s0,
          padding: t.space.s0,
          gap: t.space.s2,
          alignItems: 'stretch',
        },
      },
    },
    item: {
      base: {
        position: 'relative',
        alignItems: 'center',
      },
      variants: {
        vertical: {
          width: 'full',
          alignItems: 'stretch',
        },
      },
    },
    link: destinationRule,
    trigger: destinationRule,
    glyph: {
      base: {
        flexShrink: t.space.s0,
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
      },
      densities: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
          textSize: t.fontSize.xs,
        },
        regular: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
          textSize: t.fontSize.sm,
        },
      },
      states: {
        selected: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    label: {
      base: {
        minWidth: t.space.s0,
        truncate: 'end',
      },
      variants: {
        vertical: {
          flexGrow: t.space.s1,
        },
      },
    },
    badge: {
      base: {
        flexShrink: t.space.s0,
        padding: { x: t.space.s6, y: t.space.s1 },
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.pill,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        selected: {
          bg: t.colors.accentSubtle,
          borderColor: t.colors.accent,
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    indicator: {
      base: {
        flexShrink: t.space.s0,
        width: t.density.regular.indicator,
        height: t.density.regular.indicator,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        glyph: {
          orientation: 'down',
          text: '▾',
        },
      },
      densities: {
        compact: {
          width: t.density.compact.indicator,
          height: t.density.compact.indicator,
        },
        regular: {
          width: t.density.regular.indicator,
          height: t.density.regular.indicator,
        },
      },
      variants: {
        vertical: {
          glyph: {
            orientation: 'right',
            text: '▸',
          },
        },
      },
      states: {
        open: {
          textColor: t.colors.foreground,
          glyph: {
            orientation: 'up',
            text: '▴',
          },
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
      whenStates: [
        {
          all: ['open'],
          variant: 'vertical',
          style: {
            glyph: {
              orientation: 'down',
              text: '▾',
            },
          },
        },
      ],
    },
    viewport: {
      base: {
        minWidth: NAV_VIEWPORT_MIN_WIDTH_REGULAR,
        padding: t.space.s6,
        gap: t.space.s2,
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.md,
        shadow: 'md',
      },
      densities: {
        compact: {
          minWidth: NAV_VIEWPORT_MIN_WIDTH_COMPACT,
          padding: t.space.s4,
        },
        regular: {
          minWidth: NAV_VIEWPORT_MIN_WIDTH_REGULAR,
          padding: t.space.s6,
        },
      },
      variants: {
        vertical: {
          width: 'full',
          minWidth: t.space.s0,
          padding: { left: t.space.s16, top: t.space.s2, bottom: t.space.s4, right: t.space.s2 },
          bg: t.colors.transparent,
          borderWidth: t.stroke.none,
          radius: t.radius.none,
          shadow: 'none',
        },
      },
    },
    subList: {
      base: {
        width: 'full',
        gap: t.space.s2,
        alignItems: 'stretch',
      },
    },
    subItem: {
      base: {
        width: 'full',
        alignItems: 'stretch',
      },
    },
    subLink: {
      base: {
        position: 'relative',
        width: 'full',
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s2,
        alignItems: 'start',
        bg: t.colors.transparent,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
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
          padding: { x: t.density.compact.rowInsetX, y: t.space.s4 },
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          fontWeight: t.fontWeight.semibold,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
          hover: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
          },
        },
        focused: {
          focusRing,
        },
        disabled: {
          textColor: t.colors.disabled,
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
      whenStates: [
        {
          all: ['selected', 'focused'],
          style: {
            focusRing: {
              ...focusRing,
              inset: t.stroke.strong,
            },
          },
        },
      ],
    },
    subDescription: {
      base: {
        width: 'full',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
  };
}

function buildNavFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.sm,
  };
}

function buildDestinationRule(t: KitTokens, focusRing: SkinFocusRingSpec) {
  return {
    base: {
      position: 'relative' as const,
      minHeight: t.density.regular.rowH,
      padding: { x: t.density.regular.insetX, y: t.space.s4 },
      gap: t.space.s6,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      bg: t.colors.transparent,
      radius: t.radius.xs,
      textColor: t.colors.soft,
      textSize: t.fontSize.sm,
      lineHeight: t.lineHeight.sm,
      fontWeight: t.fontWeight.medium,
      cursor: 'pointer' as const,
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
        minHeight: t.density.compact.rowH,
        padding: { x: t.density.compact.insetX, y: t.space.s2 },
        gap: t.space.s4,
      },
      regular: {
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.insetX, y: t.space.s4 },
        gap: t.space.s6,
      },
    },
    variants: {
      vertical: {
        width: 'full' as const,
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        justifyContent: 'start' as const,
        radius: t.radius.sm,
      },
    },
    states: {
      open: {
        bg: t.colors.raised,
        textColor: t.colors.foreground,
      },
      selected: {
        bg: t.colors.selected,
        textColor: t.colors.foreground,
        fontWeight: t.fontWeight.semibold,
        edgeRules: {
          bottom: { width: t.stroke.strong, color: t.colors.accent },
        },
        hover: {
          bg: t.colors.selectedHover,
          textColor: t.colors.foreground,
        },
      },
      focused: {
        focusRing,
      },
      disabled: {
        textColor: t.colors.disabled,
        opacity: t.opacity.disabled,
        cursor: 'not-allowed' as const,
        hover: null,
        active: null,
      },
    },
    whenStates: [
      {
        all: ['selected'] as const,
        variant: 'vertical',
        style: {
          edgeRules: {
            bottom: null,
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
        },
      },
      {
        all: ['open', 'selected'] as const,
        style: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: {
            bottom: { width: t.stroke.strong, color: t.colors.accent },
          },
        },
      },
      {
        all: ['open', 'selected'] as const,
        variant: 'vertical',
        style: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: {
            bottom: null,
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
        },
      },
      {
        all: ['selected', 'focused'] as const,
        style: {
          focusRing: {
            ...focusRing,
            inset: t.stroke.strong,
          },
        },
      },
      {
        all: ['open'] as const,
        none: ['selected'] as const,
        style: {
          bg: t.colors.raised,
          textColor: t.colors.foreground,
        },
      },
    ],
  };
}
