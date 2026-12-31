/**
 * Neutral default skin rules for the `toggle` component.
 *
 * Quiet button at rest with a persistent 2px accent bottom edge and selected
 * fill when latched so latched-and-held remains distinct from held-only,
 * square 28/32 hit targets for icon-only toggles, fixed 14/16 glyph slots,
 * and a reserved inset focus frame that keeps the bottom marker visible.
 */

import type { ComponentSkinParts, SkinFocusRingSpec, SkinPartStyle } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `toggle`. */
export function buildNeutralToggleSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.stroke.strong,
    radius: t.radius.none,
  };

  const latchedRootStyle: SkinPartStyle = {
    bg: t.colors.selected,
    textColor: t.colors.foreground,
    edgeRules: {
      bottom: { width: t.stroke.strong, color: t.colors.accent },
    },
    hover: {
      bg: t.colors.selectedHover,
      textColor: t.colors.foreground,
    },
    active: {
      bg: t.colors.press,
      textColor: t.colors.foreground,
    },
  };

  const latchedHeldStyle: SkinPartStyle = {
    bg: t.colors.press,
    textColor: t.colors.foreground,
    edgeRules: {
      bottom: { width: t.stroke.strong, color: t.colors.accent },
    },
  };

  return {
    root: {
      base: {
        position: 'relative',
        height: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.none,
        borderColor: t.colors.transparent,
        radius: t.radius.sm,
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
      variants: {
        quiet: {
          bg: t.colors.plate,
          borderWidth: t.stroke.none,
          borderColor: t.colors.transparent,
          textColor: t.colors.soft,
        },
        outline: {
          bg: t.colors.transparent,
          borderWidth: t.stroke.hairline,
          borderColor: t.colors.edge,
          textColor: t.colors.soft,
          hover: {
            bg: t.colors.hover,
            borderColor: t.colors.borderStrong,
            textColor: t.colors.foreground,
          },
        },
        subtle: {
          bg: t.colors.surface,
          borderWidth: t.stroke.hairline,
          borderColor: t.colors.border,
          textColor: t.colors.soft,
          hover: {
            bg: t.colors.hover,
            textColor: t.colors.foreground,
          },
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
      densities: {
        compact: {
          height: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
          gap: t.space.s4,
        },
        regular: {
          height: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
          gap: t.space.s6,
        },
      },
      sizes: {
        xs: {
          height: t.control.xsH,
          padding: { x: t.space.s8 },
          gap: t.space.s4,
          textSize: t.fontSize.xs,
        },
        sm: {
          height: t.control.smH,
          padding: { x: t.space.s10 },
          gap: t.space.s5,
          textSize: t.fontSize.xs,
        },
        md: {
          height: t.control.mdH,
          padding: { x: t.space.s12 },
          gap: t.space.s6,
          textSize: t.fontSize.sm,
        },
        lg: {
          height: t.control.lgH,
          padding: { x: t.space.s16 },
          gap: t.space.s8,
          textSize: t.fontSize.md,
        },
      },
      states: {
        'icon-only': {
          width: t.density.regular.hitH,
          padding: t.space.s0,
        },
        selected: latchedRootStyle,
        busy: {
          cursor: 'default',
          hover: null,
          active: null,
        },
        active: {
          bg: t.colors.press,
          textColor: t.colors.foreground,
        },
        pressed: latchedRootStyle,
        disabled: {
          textColor: t.colors.disabled,
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
        focused: {
          focusRing,
        },
      },
      compoundStates: {
        'outline:pressed': {
          borderColor: t.colors.accent,
        },
        'info:pressed': {
          edgeRules: { bottom: { width: t.stroke.strong, color: t.colors.info } },
        },
        'success:pressed': {
          edgeRules: { bottom: { width: t.stroke.strong, color: t.colors.success } },
        },
        'warning:pressed': {
          edgeRules: { bottom: { width: t.stroke.strong, color: t.colors.warning } },
        },
        'danger:pressed': {
          edgeRules: { bottom: { width: t.stroke.strong, color: t.colors.danger } },
        },
        'neutral:pressed': {
          edgeRules: { bottom: { width: t.stroke.strong, color: t.colors.foreground } },
        },
      },
      whenStates: [
        {
          all: ['icon-only'],
          density: 'compact',
          style: {
            width: t.density.compact.hitH,
            padding: t.space.s0,
          },
        },
        {
          all: ['icon-only'],
          size: 'xs',
          style: { width: t.control.xsH, padding: t.space.s0 },
        },
        {
          all: ['icon-only'],
          size: 'sm',
          style: { width: t.control.smH, padding: t.space.s0 },
        },
        {
          all: ['icon-only'],
          size: 'md',
          style: { width: t.control.mdH, padding: t.space.s0 },
        },
        {
          all: ['icon-only'],
          size: 'lg',
          style: { width: t.control.lgH, padding: t.space.s0 },
        },
        {
          all: ['pressed', 'active'],
          style: latchedHeldStyle,
        },
        {
          all: ['selected', 'active'],
          style: latchedHeldStyle,
        },
      ],
    },
    glyph: {
      base: {
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textSize: t.density.regular.glyph,
        glyph: {
          size: t.density.regular.glyph,
          color: t.colors.soft,
        },
      },
      densities: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
          textSize: t.density.compact.glyph,
          glyph: { size: t.density.compact.glyph },
        },
        regular: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
          textSize: t.density.regular.glyph,
          glyph: { size: t.density.regular.glyph },
        },
      },
      states: {
        selected: {
          glyph: { color: t.colors.foreground },
        },
        pressed: {
          glyph: { color: t.colors.foreground },
        },
        disabled: {
          glyph: { color: t.colors.disabled },
        },
      },
    },
    label: {
      base: {
        truncate: true,
      },
    },
    mark: {
      base: {
        position: 'absolute',
        height: t.stroke.strong,
        inset: {
          bottom: t.space.s0,
          left: t.space.s0,
          right: t.space.s0,
        },
        bg: t.colors.accent,
      },
      tones: {
        neutral: { bg: t.colors.foreground },
        accent: { bg: t.colors.accent },
        info: { bg: t.colors.info },
        success: { bg: t.colors.success },
        warning: { bg: t.colors.warning },
        danger: { bg: t.colors.danger },
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: t.density.regular.indicator,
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
  };
}
