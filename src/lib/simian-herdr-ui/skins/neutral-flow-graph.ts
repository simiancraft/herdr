/**
 * Neutral default skin rules for the `flow-graph` directed node-and-port graph.
 *
 * Styles the outer frame, viewport toolbar, status/validation banner, pan/zoom
 * canvas stage, empty placeholder, node cards with status tone edge rules, and
 * compact interactive port buttons exclusively from `KitTokens`.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part map for `flow-graph`. */
export function buildNeutralFlowGraphSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
  };

  return {
    root: {
      base: {
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.md,
        overflowHidden: true,
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    toolbar: {
      base: {
        width: 'full',
        padding: { x: t.space.s8, y: t.space.s6 },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.plate,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          padding: { x: t.space.s6, y: t.space.s4 },
          gap: t.space.s4,
        },
        regular: {
          padding: { x: t.space.s8, y: t.space.s6 },
          gap: t.space.s6,
        },
      },
    },
    statusBanner: {
      base: {
        width: 'full',
        padding: { x: t.space.s10, y: t.space.s4 },
        gap: t.space.s6,
        alignItems: 'center',
        bg: t.colors.infoSubtle,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.info,
        fontFamily: READOUT_FONT,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        textColor: t.colors.foreground,
      },
      densities: {
        compact: {
          padding: { x: t.space.s8, y: t.space.s3 },
        },
        regular: {
          padding: { x: t.space.s10, y: t.space.s4 },
        },
      },
      states: {
        invalid: {
          bg: t.colors.dangerSubtle,
          borderColor: t.colors.danger,
          textColor: t.colors.danger,
        },
      },
    },
    stage: {
      base: {
        position: 'relative',
        overflowHidden: true,
        bg: t.colors.well,
        cursor: 'pointer',
      },
      states: {
        readonly: {
          cursor: 'default',
        },
        disabled: {
          cursor: 'not-allowed',
        },
      },
    },
    empty: {
      base: {
        position: 'absolute',
        inset: t.space.s16,
        padding: t.space.s16,
        gap: t.space.s4,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        borderStyle: 'dashed',
        radius: t.radius.sm,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.md,
      },
    },
    node: {
      base: {
        position: 'absolute',
        padding: { x: t.space.s8, y: t.space.s6 },
        gap: t.space.s4,
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        shadow: 'xs',
        cursor: 'pointer',
        overflowHidden: true,
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.borderStrong,
        },
      },
      densities: {
        compact: {
          padding: { x: t.space.s6, y: t.space.s4 },
          gap: t.space.s3,
        },
        regular: {
          padding: { x: t.space.s8, y: t.space.s6 },
          gap: t.space.s4,
        },
      },
      tones: {
        neutral: {},
        accent: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
        },
        success: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.success },
          },
        },
        warning: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.warning },
          },
        },
        danger: {
          borderColor: t.colors.danger,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.danger },
          },
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
          borderWidth: t.stroke.medium,
        },
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
        },
      },
    },
    port: {
      base: {
        padding: { x: t.space.s4, y: t.space.s1 },
        gap: t.space.s3,
        alignItems: 'center',
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.xs,
        fontFamily: READOUT_FONT,
        textSize: t.fontSize.nano,
        lineHeight: t.lineHeight.tight,
        textColor: t.colors.soft,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.accent,
          textColor: t.colors.foreground,
        },
      },
      variants: {
        input: {
          justifyContent: 'start',
        },
        output: {
          justifyContent: 'end',
        },
      },
      states: {
        pressed: {
          bg: t.colors.accentSubtle,
          borderColor: t.colors.accent,
          textColor: t.colors.accent,
          fontWeight: t.fontWeight.semibold,
        },
        active: {
          bg: t.colors.accentSubtle,
          borderColor: t.colors.accent,
          textColor: t.colors.accent,
        },
        focused: {
          focusRing,
        },
        readonly: {
          cursor: 'default',
          hover: null,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
        },
      },
    },
  };
}
