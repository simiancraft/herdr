/**
 * Neutral default skin rules for the `select` component.
 *
 * Styles a recessed well trigger with a 1px edge border, soft placeholder ink
 * distinct from committed foreground value ink, an accent border when open,
 * a danger border and 2px left edge rule when invalid, a reserved inset focus
 * frame, a sibling clear button, and an anchored popup surface.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const SELECT_SURFACE_MIN_WIDTH_COMPACT = 200;
const SELECT_SURFACE_MAX_WIDTH_COMPACT = 280;
const SELECT_SURFACE_MIN_WIDTH_REGULAR = 220;
const SELECT_SURFACE_MAX_WIDTH_REGULAR = 320;

/** Builds the neutral skin part map for `select`. */
export function buildNeutralSelectSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildSelectFocusRing(t, t.space.s0);
  const invalidFocusRing = buildSelectFocusRing(t, t.stroke.strong);

  return {
    root: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        gap: t.space.s4,
        alignItems: 'stretch',
      },
      densities: {
        compact: { gap: t.space.s2 },
        regular: { gap: t.space.s4 },
      },
    },
    controlRow: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        gap: t.space.s4,
        alignItems: 'center',
      },
      densities: {
        compact: { gap: t.space.s4 },
        regular: { gap: t.space.s4 },
      },
    },
    trigger: {
      base: {
        position: 'relative',
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.raised,
          borderColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.hover,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
          gap: t.space.s4,
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
          gap: t.space.s6,
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
        },
      },
      tones: {
        neutral: {},
        accent: { borderColor: t.colors.accent },
        info: { borderColor: t.colors.info },
        success: { borderColor: t.colors.success },
        warning: { borderColor: t.colors.warning },
        danger: { borderColor: t.colors.danger },
      },
      states: {
        open: {
          bg: t.colors.raised,
          borderColor: t.colors.accent,
          hover: {
            bg: t.colors.raised,
            borderColor: t.colors.accent,
          },
        },
        readonly: {
          bg: t.colors.surface,
          borderColor: t.colors.rule,
          cursor: 'default',
          hover: null,
          active: null,
        },
        invalid: {
          borderColor: t.colors.danger,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.danger },
          },
          hover: {
            borderColor: t.colors.danger,
          },
        },
        focused: {
          focusRing,
        },
        disabled: {
          bg: t.colors.surface,
          borderColor: t.colors.rule,
          textColor: t.colors.disabled,
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
      whenStates: [
        {
          all: ['invalid', 'focused'],
          style: {
            focusRing: invalidFocusRing,
          },
        },
      ],
    },
    valueGlyph: {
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
        open: {
          textColor: t.colors.foreground,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    valueText: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        truncate: 'end',
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.medium,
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
      variants: {
        value: {
          textColor: t.colors.foreground,
          fontWeight: t.fontWeight.medium,
        },
        placeholder: {
          textColor: t.colors.soft,
          fontWeight: t.fontWeight.regular,
        },
      },
      states: {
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
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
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
      states: {
        open: {
          textColor: t.colors.accent,
        },
        invalid: {
          textColor: t.colors.danger,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    clearButton: {
      base: {
        position: 'relative',
        width: t.density.regular.hitH,
        height: t.density.regular.hitH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.tight,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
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
          width: t.density.compact.hitH,
          height: t.density.compact.hitH,
        },
        regular: {
          width: t.density.regular.hitH,
          height: t.density.regular.hitH,
        },
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    surface: {
      base: {
        minWidth: SELECT_SURFACE_MIN_WIDTH_REGULAR,
        maxWidth: SELECT_SURFACE_MAX_WIDTH_REGULAR,
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        shadow: 'md',
        cursor: 'default',
      },
      densities: {
        compact: {
          minWidth: SELECT_SURFACE_MIN_WIDTH_COMPACT,
          maxWidth: SELECT_SURFACE_MAX_WIDTH_COMPACT,
        },
        regular: {
          minWidth: SELECT_SURFACE_MIN_WIDTH_REGULAR,
          maxWidth: SELECT_SURFACE_MAX_WIDTH_REGULAR,
        },
      },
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
    status: {
      base: {
        textColor: t.colors.danger,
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
  };
}

function buildSelectFocusRing(t: KitTokens, inset: number): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset,
    radius: t.radius.none,
  };
}
