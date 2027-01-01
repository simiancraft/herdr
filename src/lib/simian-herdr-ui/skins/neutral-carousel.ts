/**
 * Neutral default skin rules for the `carousel` component.
 *
 * Uses `KitTokens` exclusively: landscape slides at 112x64 compact and 144x80
 * regular with an 8px gap, outside round disc arrows at 20px compact and 24px
 * regular, a plate caption band below media whose 2px accent selected edge
 * persists through hover and press, a clean recessed unavailable-media frame,
 * reserved square inset focus framing, and an end-aligned position caption.
 */

import {
  besidePositionStyle,
  markParts,
  overlayArrowAlert,
  overlayArrowFocus,
  overlayArrowStyle,
} from './card-row.ts';
import type { ComponentSkinParts, SkinFocusRingSpec, SkinGlyphOrientation } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `carousel`. */
export function buildNeutralCarouselSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };

  const compactSlideW = t.space.s32 + t.space.s32 + t.space.s32 + t.space.s16;
  const compactSlideH = t.space.s32 + t.space.s32;
  const regularSlideW = t.space.s32 + t.space.s32 + t.space.s32 + t.space.s32 + t.space.s16;
  const regularSlideH = t.space.s32 + t.space.s32 + t.space.s16;

  return {
    root: {
      base: {
        width: 'full',
        gap: t.space.s6,
        bg: t.colors.transparent,
      },
      densities: {
        compact: {
          gap: t.space.s4,
        },
        regular: {
          gap: t.space.s6,
        },
      },
    },
    controls: {
      base: {
        width: 'full',
        gap: t.space.s8,
        alignItems: 'center',
      },
    },
    previous: buildDiscArrowRule(t, focusRing, 'left'),
    next: buildDiscArrowRule(t, focusRing, 'right'),
    viewport: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        overflowHidden: true,
      },
    },
    track: {
      base: {
        gap: t.space.s8,
        alignItems: 'stretch',
      },
    },
    slide: {
      base: {
        position: 'relative',
        width: regularSlideW,
        flexShrink: t.space.s0,
        overflowHidden: true,
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.none,
        cursor: 'pointer',
        hover: {
          borderColor: t.colors.edge,
        },
        active: {
          bg: t.colors.press,
        },
      },
      densities: {
        compact: {
          width: compactSlideW,
        },
        regular: {
          width: regularSlideW,
        },
      },
      states: {
        selected: {
          borderColor: t.colors.accent,
          hover: {
            borderColor: t.colors.accent,
          },
          active: {
            bg: t.colors.press,
            borderColor: t.colors.accent,
          },
        },
        focused: {
          focusRing,
        },
        disabled: {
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
    media: {
      base: {
        width: regularSlideW,
        height: regularSlideH,
        overflowHidden: true,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.well,
        textColor: t.colors.unknown,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: {
        compact: {
          width: compactSlideW,
          height: compactSlideH,
        },
        regular: {
          width: regularSlideW,
          height: regularSlideH,
        },
      },
      variants: {
        ready: {},
        unavailable: {
          padding: { x: t.space.s8, y: t.space.s6 },
          bg: t.colors.well,
          borderWidth: { bottom: t.stroke.hairline },
          borderColor: t.colors.rule,
          borderStyle: 'dashed',
          textColor: t.colors.unknown,
        },
      },
    },
    caption: {
      base: {
        position: 'relative',
        width: 'full',
        padding: { x: t.space.s8, y: t.space.s6 },
        alignItems: 'center',
        bg: t.colors.plate,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        truncate: true,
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
          padding: { x: t.space.s6, y: t.space.s4 },
        },
        regular: {
          padding: { x: t.space.s8, y: t.space.s6 },
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: {
            bottom: { width: t.stroke.strong, color: t.colors.accent },
          },
          hover: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
          },
          active: {
            bg: t.colors.press,
            textColor: t.colors.foreground,
          },
        },
        disabled: {
          textColor: t.colors.disabled,
          hover: null,
          active: null,
        },
      },
    },
    position: {
      base: {
        width: 'full',
        alignItems: 'center',
        justifyContent: 'end',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      variants: { beside: besidePositionStyle(t) },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    ...markParts(t, focusRing),
  };
}

function buildDiscArrowRule(
  t: KitTokens,
  focusRing: SkinFocusRingSpec,
  orientation: SkinGlyphOrientation,
) {
  return {
    base: {
      position: 'relative' as const,
      width: t.density.regular.discSize,
      height: t.density.regular.discSize,
      flexShrink: t.space.s0,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      bg: t.colors.plate,
      borderWidth: t.stroke.hairline,
      borderColor: t.colors.edge,
      radius: t.radius.pill,
      textColor: t.colors.soft,
      textSize: t.fontSize.xs,
      cursor: 'pointer' as const,
      glyph: {
        orientation,
        color: t.colors.soft,
        size: t.density.regular.indicator,
      },
      hover: {
        bg: t.colors.hover,
        borderColor: t.colors.foreground,
        textColor: t.colors.foreground,
      },
      active: {
        bg: t.colors.press,
        textColor: t.colors.foreground,
      },
    },
    densities: {
      compact: {
        width: t.density.compact.discSize,
        height: t.density.compact.discSize,
        glyph: {
          size: t.density.compact.indicator,
        },
      },
      regular: {
        width: t.density.regular.discSize,
        height: t.density.regular.discSize,
        glyph: {
          size: t.density.regular.indicator,
        },
      },
    },
    variants: { overlay: overlayArrowStyle(t) },
    compound: { 'overlay:danger': overlayArrowAlert(t) },
    whenStates: overlayArrowFocus(t, focusRing),
    states: {
      focused: {
        focusRing,
      },
      disabled: {
        bg: t.colors.plate,
        borderColor: t.colors.rule,
        textColor: t.colors.disabled,
        glyph: {
          color: t.colors.disabled,
        },
        cursor: 'not-allowed' as const,
        hover: null,
        active: null,
      },
    },
  };
}
