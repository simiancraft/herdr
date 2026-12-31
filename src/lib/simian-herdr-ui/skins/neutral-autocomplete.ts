/**
 * Neutral default skin rules for the `autocomplete` component.
 *
 * Styles the recessed free-text control well, leading adornment, combobox
 * editor, clear button, anchored suggestion surface, listbox container,
 * highlighted option rows with a 2px accent left edge rule, metadata column,
 * and calm status notice when zero suggestions match.
 */

import type { ComponentSkinParts, SkinEdgeRules, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const AUTOCOMPLETE_SURFACE_MIN_W_COMPACT = 220;
const AUTOCOMPLETE_SURFACE_MIN_W_REGULAR = 260;
const AUTOCOMPLETE_SURFACE_MAX_W_COMPACT = 320;
const AUTOCOMPLETE_SURFACE_MAX_W_REGULAR = 380;

/** Builds the neutral skin part table for `autocomplete`. */
export function buildNeutralAutocompleteSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildAutocompleteFocusRing(t, t.space.s0);
  const invalidFocusRing = buildAutocompleteFocusRing(t, t.stroke.strong);
  const highlightedEdge: SkinEdgeRules = {
    left: { width: t.stroke.strong, color: t.colors.accent },
  };

  return {
    root: {
      base: {
        position: 'relative',
        width: 'full',
        minWidth: t.space.s0,
        alignItems: 'stretch',
      },
    },
    control: {
      base: {
        position: 'relative',
        width: 'full',
        minWidth: t.space.s0,
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
        alignItems: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.none,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
        hover: {
          borderColor: t.colors.foreground,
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
          borderColor: t.colors.accent,
        },
        readonly: {
          bg: t.colors.surface,
          borderColor: t.colors.rule,
          cursor: 'default',
          hover: null,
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
    leading: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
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
    editor: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        alignItems: 'center',
        overflowHidden: true,
        textColor: t.colors.foreground,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    clearButton: {
      base: {
        position: 'relative',
        width: t.control.xsH,
        height: t.control.xsH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        radius: t.radius.none,
        textColor: t.colors.soft,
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
    surface: {
      base: {
        minWidth: AUTOCOMPLETE_SURFACE_MIN_W_REGULAR,
        maxWidth: AUTOCOMPLETE_SURFACE_MAX_W_REGULAR,
        padding: t.space.s4,
        gap: t.space.s2,
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        shadow: 'md',
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.md,
        cursor: 'default',
      },
      densities: {
        compact: {
          minWidth: AUTOCOMPLETE_SURFACE_MIN_W_COMPACT,
          maxWidth: AUTOCOMPLETE_SURFACE_MAX_W_COMPACT,
          padding: t.space.s3,
          gap: t.space.s2,
        },
        regular: {
          minWidth: AUTOCOMPLETE_SURFACE_MIN_W_REGULAR,
          maxWidth: AUTOCOMPLETE_SURFACE_MAX_W_REGULAR,
          padding: t.space.s4,
          gap: t.space.s2,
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
    list: {
      base: {
        width: 'full',
        gap: t.space.s1,
      },
    },
    suggestion: {
      base: {
        position: 'relative',
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.transparent,
        radius: t.radius.xs,
        textColor: t.colors.foreground,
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
        highlighted: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: highlightedEdge,
          hover: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
          },
        },
        disabled: {
          textColor: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    suggestionLabel: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        highlighted: {
          fontWeight: t.fontWeight.semibold,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    suggestionMeta: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'end',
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
    freeTextNotice: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s8 },
        alignItems: 'center',
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.xs,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s6 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s8 },
        },
      },
    },
  };
}

function buildAutocompleteFocusRing(t: KitTokens, inset: number): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset,
    radius: t.radius.none,
  };
}
