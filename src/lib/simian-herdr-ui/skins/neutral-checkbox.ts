/**
 * Neutral skin specification for `checkbox`.
 *
 * Uses `KitTokens` exclusively: 28/32 hit height by compact/regular density,
 * square 14/16 box with 1 px edge and well fill, accent checked fill with
 * high-contrast tick, accentSubtle indeterminate fill with horizontal bar,
 * warm inset focus frame on root, and clear disabled and invalid states.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part rules for the `checkbox` component. */
export function buildNeutralCheckboxSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = checkboxFocusRing(t);
  return {
    root: {
      base: {
        minHeight: t.density.regular.hitH,
        gap: t.space.s6,
        padding: { x: t.space.s4, y: t.space.s2 },
        alignItems: 'center',
        radius: t.radius.sm,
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
        },
        regular: {
          minHeight: t.density.regular.hitH,
        },
      },
      states: {
        readonly: {
          cursor: 'default',
          hover: null,
          active: null,
        },
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    box: {
      base: {
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.none,
        flexShrink: t.space.s0,
        hover: {
          borderColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
        },
        regular: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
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
        checked: {
          bg: t.colors.accent,
          borderColor: t.colors.accent,
        },
        indeterminate: {
          bg: t.colors.accentSubtle,
          borderColor: t.colors.accent,
        },
        invalid: {
          borderColor: t.colors.danger,
        },
        readonly: {
          hover: null,
        },
        disabled: {
          borderColor: t.colors.disabled,
          hover: null,
        },
      },
      compoundStates: {
        'neutral:checked': {
          bg: t.colors.solid,
          borderColor: t.colors.solid,
        },
        'success:checked': {
          bg: t.colors.success,
          borderColor: t.colors.success,
        },
        'warning:checked': {
          bg: t.colors.warning,
          borderColor: t.colors.warning,
        },
        'danger:checked': {
          bg: t.colors.danger,
          borderColor: t.colors.danger,
        },
        'neutral:indeterminate': {
          bg: t.colors.surface,
          borderColor: t.colors.solid,
        },
        'success:indeterminate': {
          bg: t.colors.successSubtle,
          borderColor: t.colors.success,
        },
        'warning:indeterminate': {
          bg: t.colors.warningSubtle,
          borderColor: t.colors.warning,
        },
        'danger:indeterminate': {
          bg: t.colors.dangerSubtle,
          borderColor: t.colors.danger,
        },
      },
      whenStates: [
        {
          all: ['checked', 'invalid'],
          style: {
            bg: t.colors.danger,
            borderColor: t.colors.danger,
          },
        },
        {
          all: ['indeterminate', 'invalid'],
          style: {
            bg: t.colors.dangerSubtle,
            borderColor: t.colors.danger,
          },
        },
        {
          all: ['checked', 'disabled'],
          style: {
            bg: t.colors.disabled,
            borderColor: t.colors.disabled,
          },
        },
        {
          all: ['indeterminate', 'disabled'],
          style: {
            bg: t.colors.well,
            borderColor: t.colors.disabled,
          },
        },
      ],
    },
    indicator: {
      base: {
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.accentForeground,
        textSize: t.fontSize.xs,
        fontWeight: t.fontWeight.bold,
        lineHeight: t.lineHeight.tight,
      },
      densities: {
        compact: {
          textSize: t.fontSize.nano,
        },
        regular: {
          textSize: t.fontSize.xs,
        },
      },
      states: {
        checked: {
          textColor: t.colors.accentForeground,
        },
        indeterminate: {
          textColor: t.colors.accent,
        },
        disabled: {
          textColor: t.colors.well,
        },
      },
      compoundStates: {
        'neutral:checked': {
          textColor: t.colors.solidForeground,
        },
        'neutral:indeterminate': {
          textColor: t.colors.solid,
        },
        'success:indeterminate': {
          textColor: t.colors.success,
        },
        'warning:indeterminate': {
          textColor: t.colors.warning,
        },
        'danger:indeterminate': {
          textColor: t.colors.danger,
        },
      },
      whenStates: [
        {
          all: ['checked', 'invalid'],
          style: {
            textColor: t.colors.accentForeground,
          },
        },
        {
          all: ['indeterminate', 'invalid'],
          style: {
            textColor: t.colors.danger,
          },
        },
        {
          all: ['indeterminate', 'disabled'],
          style: {
            textColor: t.colors.disabled,
          },
        },
      ],
    },
    label: {
      base: {
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      sizes: {
        xs: { textSize: t.fontSize.xs, lineHeight: t.lineHeight.sm },
        sm: { textSize: t.fontSize.sm, lineHeight: t.lineHeight.sm },
        md: { textSize: t.fontSize.md, lineHeight: t.lineHeight.body },
        lg: { textSize: t.fontSize.lg, lineHeight: t.lineHeight.lg },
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
    description: {
      base: {
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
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

function checkboxFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
  };
}
