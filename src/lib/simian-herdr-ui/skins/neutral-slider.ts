/**
 * Neutral skin definition for the `slider` component.
 *
 * Styles the 4px well groove track, tone-aware fill from start to thumb center,
 * 12px compact / 14px regular ink disc thumb with 1px well rim and warm focus
 * frame, right-aligned reserved value slot, and pending spinner.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/**
 * Builds the neutral skin part table for `slider`.
 */
export function buildNeutralSliderSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    radius: t.radius.pill,
  };

  return {
    root: {
      base: {
        minHeight: t.density.regular.hitH,
        gap: t.space.s10,
        padding: { x: t.space.s4, y: t.space.s2 },
        alignItems: 'center',
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          gap: t.space.s8,
        },
        regular: {
          minHeight: t.density.regular.hitH,
          gap: t.space.s10,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    label: {
      base: {
        flexShrink: t.space.s0,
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
    track: {
      base: {
        height: t.density.regular.hitH,
        justifyContent: 'center',
        flexShrink: 0,
        cursor: 'pointer',
      },
      densities: { compact: { height: t.density.compact.hitH } },
      states: { readonly: { cursor: 'default' }, disabled: { cursor: 'not-allowed' } },
    },
    rail: {
      base: {
        position: 'relative',
        height: t.control.sliderTrackH,
        bg: t.colors.well,
        radius: t.radius.pill,
        flexShrink: t.space.s0,
        cursor: 'pointer',
      },
      states: {
        readonly: {
          cursor: 'default',
        },
        disabled: {
          bg: t.colors.surface,
          cursor: 'not-allowed',
        },
      },
    },
    fill: {
      base: {
        transitions: [{ property: 'width', duration: t.motion.tintMs, easing: 'ease-out' }],
        position: 'absolute',
        inset: { left: t.space.s0, top: t.space.s0 },
        height: t.control.sliderTrackH,
        bg: t.colors.accent,
        radius: t.radius.pill,
      },
      tones: {
        neutral: { bg: t.colors.solid },
        accent: { bg: t.colors.accent },
        info: { bg: t.colors.info },
        success: { bg: t.colors.success },
        warning: { bg: t.colors.warning },
        danger: { bg: t.colors.danger },
      },
      states: {
        disabled: {
          bg: t.colors.muted,
        },
      },
    },
    thumb: {
      base: {
        transitions: [{ property: 'left', duration: t.motion.tintMs, easing: 'ease-out' }],
        position: 'absolute',
        width: t.density.regular.indicator,
        height: t.density.regular.indicator,
        bg: t.colors.foreground,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.well,
        radius: t.radius.pill,
        cursor: 'pointer',
        hover: {
          bg: t.colors.foreground,
          borderColor: t.colors.accent,
        },
        active: {
          bg: t.colors.accent,
          borderColor: t.colors.well,
        },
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
        readonly: {
          cursor: 'default',
          hover: null,
          active: null,
        },
        focused: {
          focusRing,
        },
        disabled: {
          bg: t.colors.disabled,
          borderColor: t.colors.well,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
    },
    value: {
      base: {
        minWidth: t.space.s32,
        flexShrink: t.space.s0,
        justifyContent: 'end',
        alignItems: 'center',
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
    spinner: {
      base: {
        flexShrink: t.space.s0,
        minWidth: t.control.iconSm,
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
