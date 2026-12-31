/**
 * Neutral skin rules for the `collapsible` component.
 *
 * Uses `KitTokens` exclusively for plate surfaces, compact and regular trigger
 * heights (28/32), body insets (10/12), a 1 px rule beneath an open trigger,
 * chevron brightening on open, and a reserved non-shifting focus ring.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part map for `collapsible`. */
export function buildNeutralCollapsibleSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildCollapsibleFocusRing(t);
  return {
    root: {
      base: {
        width: 'full',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.sm,
      },
    },
    trigger: {
      base: {
        width: 'full',
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.plate,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
        },
        active: {
          bg: t.colors.press,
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
        open: {
          edgeRules: {
            bottom: { width: t.stroke.hairline, color: t.colors.rule },
          },
        },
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
    title: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    count: {
      base: {
        flexShrink: t.space.s0,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
    },
    chevron: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        glyph: {
          orientation: 'right',
          color: t.colors.soft,
          size: t.density.regular.indicator,
        },
      },
      densities: {
        compact: {
          glyph: { size: t.density.compact.indicator },
        },
        regular: {
          glyph: { size: t.density.regular.indicator },
        },
      },
      states: {
        closed: {
          textColor: t.colors.soft,
          glyph: {
            orientation: 'right',
            color: t.colors.soft,
          },
        },
        open: {
          textColor: t.colors.foreground,
          glyph: {
            orientation: 'down',
            color: t.colors.foreground,
          },
        },
        disabled: {
          textColor: t.colors.disabled,
          glyph: {
            color: t.colors.disabled,
          },
        },
      },
    },
    body: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        gap: t.space.s6,
        bg: t.colors.plate,
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s10 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        },
      },
      states: {
        closed: {
          height: t.space.s0,
          padding: t.space.s0,
          overflowHidden: true,
          opacity: t.opacity.transparent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
  };
}

function buildCollapsibleFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };
}
