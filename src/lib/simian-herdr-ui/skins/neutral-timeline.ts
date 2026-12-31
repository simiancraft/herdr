/**
 * Neutral default skin rules for the `timeline` component.
 *
 * Uses `KitTokens` exclusively: aligned right-justified timestamp column in
 * soft or unknown ink, single 1px hairline spine terminating before the final
 * entry, 8px compact and 10px regular tone-bearing symbol nodes, 8px gap from
 * rail to entry plates, 2px cyan left edge rule on selected entries, and a
 * reserved warm inset focus frame.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `timeline`. */
export function buildNeutralTimelineSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = timelineFocusRing(t);
  const compactTimestampW = t.space.s32 + t.space.s32 + t.space.s16;
  const regularTimestampW = t.space.s32 + t.space.s32 + t.space.s24;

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
    row: {
      base: {
        width: 'full',
        gap: t.space.s8,
        alignItems: 'stretch',
      },
    },
    timestamp: {
      base: {
        width: regularTimestampW,
        flexShrink: t.space.s0,
        padding: { top: t.space.s8 },
        justifyContent: 'end',
        alignItems: 'start',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        truncate: true,
      },
      densities: {
        compact: {
          width: compactTimestampW,
          padding: { top: t.space.s6 },
        },
        regular: {
          width: regularTimestampW,
          padding: { top: t.space.s8 },
        },
      },
      variants: {
        reported: {
          textColor: t.colors.soft,
        },
        unreported: {
          textColor: t.colors.unknown,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    rail: {
      base: {
        width: t.space.s12,
        flexShrink: t.space.s0,
        padding: { top: t.space.s10 },
        alignItems: 'center',
      },
      densities: {
        compact: {
          width: t.space.s10,
          padding: { top: t.space.s8 },
        },
        regular: {
          width: t.space.s12,
          padding: { top: t.space.s10 },
        },
      },
    },
    node: {
      base: {
        width: t.space.s10,
        height: t.space.s10,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.soft,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.pill,
        textColor: t.colors.well,
        textSize: t.fontSize.nano,
        lineHeight: t.lineHeight.tight,
      },
      densities: {
        compact: {
          width: t.space.s8,
          height: t.space.s8,
        },
        regular: {
          width: t.space.s10,
          height: t.space.s10,
        },
      },
      tones: {
        neutral: {
          bg: t.colors.soft,
          borderColor: t.colors.edge,
        },
        accent: {
          bg: t.colors.accent,
          borderColor: t.colors.accent,
        },
        info: {
          bg: t.colors.info,
          borderColor: t.colors.info,
        },
        success: {
          bg: t.colors.success,
          borderColor: t.colors.success,
        },
        warning: {
          bg: t.colors.warning,
          borderColor: t.colors.warning,
        },
        danger: {
          bg: t.colors.danger,
          borderColor: t.colors.danger,
        },
      },
      states: {
        disabled: {
          bg: t.colors.disabled,
          borderColor: t.colors.disabled,
        },
      },
    },
    spine: {
      base: {
        width: t.stroke.hairline,
        flexGrow: t.space.s1,
        minHeight: t.space.s8,
        margin: { top: t.space.s4 },
        bg: t.colors.rule,
      },
      densities: {
        compact: {
          minHeight: t.space.s6,
        },
        regular: {
          minHeight: t.space.s8,
        },
      },
    },
    entry: {
      base: {
        position: 'relative',
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s8 },
        gap: t.space.s2,
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.none,
        textColor: t.colors.foreground,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s6 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s8 },
        },
      },
      variants: {
        interactive: {
          cursor: 'pointer',
          hover: {
            bg: t.colors.hover,
            textColor: t.colors.foreground,
          },
          active: {
            bg: t.colors.press,
          },
        },
        passive: {
          cursor: 'default',
          hover: null,
          active: null,
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
          hover: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
          },
          active: {
            bg: t.colors.press,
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
    title: {
      base: {
        width: 'full',
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        textColor: t.colors.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
        fontWeight: t.fontWeight.semibold,
        truncate: true,
      },
      densities: {
        compact: {
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
        },
        regular: {
          textSize: t.fontSize.title,
          lineHeight: t.lineHeight.title,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    detail: {
      base: {
        width: 'full',
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
      },
      densities: {
        compact: {
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
        },
        regular: {
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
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

function timelineFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };
}
