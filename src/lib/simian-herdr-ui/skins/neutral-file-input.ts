/**
 * Neutral default skin rules for the `file-input` component.
 *
 * Uses `KitTokens` exclusively for recessed well dropzones, solid plate
 * selected rows with 2px accent edge rules, start-truncated monospace file
 * paths, compact and regular density geometry, reserved inset focus frames,
 * reduced-motion pending indicators, and danger validation alerts.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part table for `file-input`. */
export function buildNeutralFileInputSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildFileInputFocusRing(t);

  return {
    root: {
      base: {
        width: 'full',
        gap: t.space.s6,
        alignItems: 'stretch',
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
    dropzone: {
      base: {
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.insetX, y: t.space.s8 },
        gap: t.space.s10,
        alignItems: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        borderStyle: 'dashed',
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.insetX, y: t.space.s6 },
          gap: t.space.s8,
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.insetX, y: t.space.s8 },
          gap: t.space.s10,
        },
      },
      states: {
        selected: {
          bg: t.colors.plate,
          borderStyle: 'solid',
          borderColor: t.colors.borderStrong,
        },
        invalid: {
          borderStyle: 'solid',
          borderColor: t.colors.danger,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.danger },
          },
        },
        disabled: {
          opacity: t.opacity.disabled,
          borderColor: t.colors.rule,
        },
      },
    },
    trigger: {
      base: {
        flexShrink: t.space.s0,
        height: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.borderStrong,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.accent,
        },
        active: {
          bg: t.colors.press,
        },
      },
      densities: {
        compact: {
          height: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
        },
        regular: {
          height: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
        },
      },
      states: {
        busy: {
          cursor: 'default',
          hover: null,
          active: null,
        },
        focused: {
          focusRing,
        },
        disabled: {
          bg: t.colors.surface,
          borderColor: t.colors.rule,
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    summary: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.regular,
      },
      states: {
        invalid: {
          textColor: t.colors.danger,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        minWidth: t.density.regular.indicator,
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
      densities: {
        compact: {
          minWidth: t.density.compact.indicator,
        },
        regular: {
          minWidth: t.density.regular.indicator,
        },
      },
    },
    list: {
      base: {
        width: 'full',
        gap: t.space.s4,
        alignItems: 'stretch',
      },
      densities: {
        compact: {
          gap: t.space.s2,
        },
        regular: {
          gap: t.space.s4,
        },
      },
    },
    item: {
      base: {
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.sm,
        edgeRules: {
          left: { width: t.stroke.strong, color: t.colors.accent },
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s4 },
          gap: t.space.s6,
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
          gap: t.space.s8,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    path: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        truncate: 'start',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontFamily: READOUT_FONT,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    remove: {
      base: {
        flexShrink: t.space.s0,
        width: t.density.regular.discSize,
        height: t.density.regular.discSize,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.transparent,
        radius: t.radius.sm,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.rule,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.press,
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
    error: {
      base: {
        width: 'full',
        padding: { x: t.space.s10, y: t.space.s6 },
        bg: t.colors.dangerSubtle,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.danger,
        radius: t.radius.sm,
        edgeRules: {
          left: { width: t.stroke.strong, color: t.colors.danger },
        },
        textColor: t.colors.danger,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: {
        compact: {
          padding: { x: t.space.s8, y: t.space.s4 },
        },
        regular: {
          padding: { x: t.space.s10, y: t.space.s6 },
        },
      },
    },
  };
}

function buildFileInputFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.none,
  };
}
