/**
 * Neutral default skin for `spinner`.
 *
 * Renders a 14px (compact) or 16px (regular) cyan open arc on plate with a 6px
 * gap to the optional pending verb label, switching to a static open arc under
 * reduced motion.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const OPEN_ARC_FRAMES = ['◜', '◠', '◝', '◞', '◡', '◟'] as const;

/** Builds the neutral skin rules for every `spinner` part. */
export function buildNeutralSpinnerSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        padding: { x: t.space.s8, y: t.space.s4 },
        gap: t.space.s6,
        alignItems: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
      },
      variants: {
        plate: {},
        inline: {
          padding: t.space.s0,
          bg: t.colors.transparent,
          borderWidth: t.stroke.none,
          borderColor: t.colors.transparent,
        },
      },
    },
    arc: {
      base: {
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: t.space.s0,
        textSize: t.density.regular.glyph,
        textColor: t.colors.accent,
        pendingIndicator: {
          frames: OPEN_ARC_FRAMES,
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '◠',
          size: t.density.regular.glyph,
          color: t.colors.accent,
        },
      },
      densities: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
          textSize: t.density.compact.glyph,
          pendingIndicator: {
            frames: OPEN_ARC_FRAMES,
            frameMs: t.motion.spinnerFrameMs,
            staticMark: '◠',
            size: t.density.compact.glyph,
            color: t.colors.accent,
          },
        },
        regular: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
          textSize: t.density.regular.glyph,
          pendingIndicator: {
            frames: OPEN_ARC_FRAMES,
            frameMs: t.motion.spinnerFrameMs,
            staticMark: '◠',
            size: t.density.regular.glyph,
            color: t.colors.accent,
          },
        },
      },
      tones: {
        neutral: {
          textColor: t.colors.soft,
          pendingIndicator: { color: t.colors.soft },
        },
        accent: {
          textColor: t.colors.accent,
          pendingIndicator: { color: t.colors.accent },
        },
        info: {
          textColor: t.colors.info,
          pendingIndicator: { color: t.colors.info },
        },
        success: {
          textColor: t.colors.success,
          pendingIndicator: { color: t.colors.success },
        },
        warning: {
          textColor: t.colors.warning,
          pendingIndicator: { color: t.colors.warning },
        },
        danger: {
          textColor: t.colors.danger,
          pendingIndicator: { color: t.colors.danger },
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
          pendingIndicator: { color: t.colors.disabled },
        },
      },
    },
    label: {
      base: {
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.medium,
      },
      sizes: {
        xs: { textSize: t.fontSize.xs },
        sm: { textSize: t.fontSize.xs },
        md: { textSize: t.fontSize.sm },
        lg: { textSize: t.fontSize.md },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
  };
}
