/**
 * Neutral default skin for `rating`.
 *
 * Committed marks render in solid ink, preview marks take a cyan outline,
 * empty marks use edge outline ink, and the adjustable mark cell receives
 * the warm inset focus frame without shifting layout.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

export function buildNeutralRatingSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        gap: t.space.s8,
        alignItems: 'center',
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    marks: {
      base: {
        gap: t.space.s2,
        alignItems: 'center',
      },
    },
    mark: {
      base: {
        width: t.density.regular.discSize,
        height: t.density.regular.discSize,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.transparent,
        radius: t.radius.sm,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
        },
      },
      densities: {
        compact: {
          width: t.density.compact.discSize,
          height: t.density.compact.discSize,
        },
        regular: {
          width: t.density.regular.discSize,
          height: t.density.regular.discSize,
        },
      },
      states: {
        highlighted: {
          borderColor: t.colors.accent,
          bg: t.colors.accentSubtle,
        },
        active: {
          borderColor: t.colors.accent,
          bg: t.colors.press,
        },
        readonly: {
          cursor: 'default',
          hover: null,
        },
        focused: {
          focusRing,
        },
        disabled: {
          cursor: 'not-allowed',
          hover: null,
        },
      },
    },
    glyph: {
      base: {
        alignItems: 'center',
        justifyContent: 'center',
        textSize: t.density.regular.glyph,
        textColor: t.colors.edge,
      },
      densities: {
        compact: {
          textSize: t.density.compact.glyph,
        },
        regular: {
          textSize: t.density.regular.glyph,
        },
      },
      tones: {
        neutral: {},
        accent: {},
        info: {},
        success: {},
        warning: {},
        danger: {},
      },
      states: {
        selected: {
          textColor: t.colors.foreground,
        },
        highlighted: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
      whenStates: [
        {
          all: ['selected', 'highlighted'],
          style: {
            textColor: t.colors.accent,
          },
        },
        {
          all: ['selected', 'disabled'],
          style: {
            textColor: t.colors.dim,
          },
        },
      ],
      compoundStates: {
        'warning:selected': {
          textColor: t.colors.warning,
        },
        'success:selected': {
          textColor: t.colors.success,
        },
        'accent:selected': {
          textColor: t.colors.accent,
        },
      },
    },
    caption: {
      base: {
        minWidth: t.space.s32 + t.space.s16,
        textSize: t.fontSize.xs,
        fontWeight: t.fontWeight.medium,
        textColor: t.colors.soft,
      },
      states: {
        highlighted: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    clear: {
      base: {
        height: t.control.xsH,
        padding: { x: t.space.s6 },
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textSize: t.fontSize.xs,
        textColor: t.colors.soft,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          cursor: 'not-allowed',
          hover: null,
        },
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
    },
  };
}

function standardFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
  };
}
