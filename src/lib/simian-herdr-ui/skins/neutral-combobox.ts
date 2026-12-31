/**
 * Neutral default skin rules for the `combobox` component.
 *
 * Keeps committed choice visually distinct from the live filter query and the
 * active keyboard target: `committedReadout` renders as a pill caption,
 * committed `selected` options carry a 2px accent left edge rule and tinted
 * surface, uncommitted `active` keyboard targets carry a plate highlight, and
 * keyboard-focused controls render a warm inset focus frame.
 */

import type { ComponentSkinParts, SkinEdgeRules, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const SURFACE_MIN_WIDTH_COMPACT = 220;
const SURFACE_MIN_WIDTH_REGULAR = 260;

/** Builds the neutral skin part table for `combobox`. */
export function buildNeutralComboboxSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildComboboxFocusRing(t, t.space.s0);
  const invalidFocusRing = buildComboboxFocusRing(t, t.stroke.strong);
  const selectedEdge: SkinEdgeRules = {
    left: { width: t.stroke.strong, color: t.colors.accent },
  };

  return {
    root: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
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
    committedReadout: {
      base: {
        alignItems: 'center',
        gap: t.space.s4,
        padding: { x: t.space.s8, y: t.space.s2 },
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.pill,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: {
        compact: {
          padding: { x: t.space.s6, y: t.space.s1 },
        },
        regular: {
          padding: { x: t.space.s8, y: t.space.s2 },
        },
      },
      states: {
        selected: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
          textColor: t.colors.foreground,
          fontWeight: t.fontWeight.semibold,
        },
        readonly: {
          borderColor: t.colors.rule,
        },
        disabled: {
          textColor: t.colors.disabled,
          opacity: t.opacity.disabled,
        },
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
        radius: t.radius.sm,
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
        radius: t.radius.xs,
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
    toggleButton: {
      base: {
        position: 'relative',
        width: t.control.xsH,
        height: t.control.xsH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        radius: t.radius.xs,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.semibold,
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
        open: {
          textColor: t.colors.accent,
        },
        readonly: {
          cursor: 'default',
          hover: null,
          active: null,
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
    surface: {
      base: {
        minWidth: SURFACE_MIN_WIDTH_REGULAR,
        padding: { y: t.space.s4 },
        bg: t.colors.popover,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.md,
        shadow: 'md',
      },
      densities: {
        compact: {
          minWidth: SURFACE_MIN_WIDTH_COMPACT,
          padding: { y: t.space.s2 },
        },
        regular: {
          minWidth: SURFACE_MIN_WIDTH_REGULAR,
          padding: { y: t.space.s4 },
        },
      },
    },
    list: {
      base: {
        width: 'full',
        gap: t.space.s1,
        bg: t.colors.transparent,
      },
    },
    groupLabel: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, top: t.space.s6, bottom: t.space.s2 },
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.semibold,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, top: t.space.s4, bottom: t.space.s2 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, top: t.space.s6, bottom: t.space.s2 },
        },
      },
    },
    option: {
      base: {
        position: 'relative',
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        bg: t.colors.plate,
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
        selected: {
          bg: t.colors.selected,
          textColor: t.colors.foreground,
          edgeRules: selectedEdge,
          hover: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
          },
        },
        active: {
          bg: t.colors.hover,
          textColor: t.colors.foreground,
        },
        readonly: {
          cursor: 'default',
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
          all: ['selected', 'active'],
          style: {
            bg: t.colors.selectedHover,
            textColor: t.colors.foreground,
            edgeRules: selectedEdge,
          },
        },
        {
          all: ['selected', 'disabled'],
          style: {
            edgeRules: selectedEdge,
          },
        },
      ],
    },
    indicator: {
      base: {
        flexShrink: t.space.s0,
        width: t.density.regular.indicator,
        height: t.density.regular.indicator,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.accent,
        textSize: t.fontSize.xs,
        fontWeight: t.fontWeight.bold,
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
        selected: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    optionLabel: {
      base: {
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        selected: {
          textColor: t.colors.foreground,
          fontWeight: t.fontWeight.semibold,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    optionDescription: {
      base: {
        minWidth: t.space.s0,
        truncate: 'end',
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    optionMeta: {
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
    empty: {
      base: {
        width: 'full',
        minHeight: t.density.regular.rowH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        },
      },
    },
  };
}

function buildComboboxFocusRing(t: KitTokens, inset: number): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset,
    radius: t.radius.sm,
  };
}
