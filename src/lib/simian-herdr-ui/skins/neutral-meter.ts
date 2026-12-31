/**
 * Neutral skin definition for the `meter` component.
 *
 * Uses `KitTokens` exclusively with zero bare numeric literals or hex colors.
 * Supports compact (72x4 track, 20px row), inspector (96x6 track, 24px row),
 * and standalone (full-width track) arrangements.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral `ComponentSkinParts` table for `meter`. */
export function buildNeutralMeterSkin(t: KitTokens): ComponentSkinParts {
  const compactTrackW = t.space.s24 + t.space.s24 + t.space.s24;
  const inspectorTrackW = t.space.s32 + t.space.s32 + t.space.s32;
  const compactLabelW = t.space.s32 + t.space.s32;
  const inspectorLabelW = t.space.s32 + t.space.s32 + t.space.s24;
  const compactValueW = t.space.s32 + t.space.s24;
  const inspectorValueW = t.space.s32 + t.space.s32;

  return {
    root: {
      base: {
        minHeight: t.space.s24,
        gap: t.space.s8,
        alignItems: 'center',
        textColor: t.colors.foreground,
      },
      variants: {
        compact: {
          minHeight: t.space.s20,
          gap: t.space.s6,
          alignItems: 'center',
        },
        inspector: {
          minHeight: t.space.s24,
          gap: t.space.s8,
          alignItems: 'center',
        },
        standalone: {
          width: 'full',
          minHeight: t.space.s24,
          gap: t.space.s6,
          alignItems: 'stretch',
        },
      },
      densities: {
        compact: {
          minHeight: t.space.s20,
        },
        regular: {
          minHeight: t.space.s24,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.soft,
        },
      },
    },
    glyph: {
      base: {
        width: t.density.regular.glyph,
        height: t.density.regular.glyph,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.accent,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      variants: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
          textSize: t.fontSize.xs,
          lineHeight: t.lineHeight.tight,
        },
        inspector: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
        },
        standalone: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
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
        neutral: { textColor: t.colors.soft },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
    },
    label: {
      base: {
        minWidth: inspectorLabelW,
        flexShrink: t.space.s0,
        truncate: true,
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
      },
      variants: {
        compact: {
          minWidth: compactLabelW,
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
          fontWeight: t.fontWeight.medium,
        },
        inspector: {
          minWidth: inspectorLabelW,
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
        },
        standalone: {
          minWidth: t.space.s0,
          flexGrow: t.space.s1,
          flexShrink: t.space.s1,
          textColor: t.colors.foreground,
          textSize: t.fontSize.title,
          lineHeight: t.lineHeight.title,
          fontWeight: t.fontWeight.semibold,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.muted,
        },
      },
    },
    track: {
      base: {
        position: 'relative',
        width: inspectorTrackW,
        height: t.control.progressH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        bg: t.colors.well,
        borderWidth: { x: t.stroke.hairline },
        borderColor: t.colors.edge,
        radius: t.radius.none,
      },
      variants: {
        compact: {
          width: compactTrackW,
          height: t.control.sliderTrackH,
        },
        inspector: {
          width: inspectorTrackW,
          height: t.control.progressH,
        },
        standalone: {
          width: 'full',
          height: t.control.progressH,
          flexShrink: t.space.s1,
        },
      },
      states: {
        disabled: {
          borderColor: t.colors.rule,
        },
      },
    },
    fill: {
      base: {
        transitions: [{ property: 'width', duration: t.motion.normalMs, easing: 'ease-out' }],
        height: 'full',
        bg: t.colors.accent,
        radius: t.radius.none,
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
        active: {
          minWidth: t.stroke.hairline,
        },
      },
    },
    segment: {
      base: {
        transitions: [{ property: 'opacity', duration: t.motion.fastMs, easing: 'ease-out' }],
        position: 'relative',
        flexGrow: t.space.s1,
        height: 'full',
        overflowHidden: true,
        bg: t.colors.well,
        borderWidth: { x: t.stroke.hairline },
        borderColor: t.colors.edge,
        radius: t.radius.none,
      },
      states: {
        active: {
          bg: t.colors.accent,
          borderWidth: t.stroke.none,
        },
        disabled: {
          borderColor: t.colors.rule,
        },
      },
      compoundStates: {
        'neutral:active': { bg: t.colors.solid },
        'accent:active': { bg: t.colors.accent },
        'info:active': { bg: t.colors.info },
        'success:active': { bg: t.colors.success },
        'warning:active': { bg: t.colors.warning },
        'danger:active': { bg: t.colors.danger },
      },
    },
    threshold: {
      base: {
        position: 'absolute',
        inset: { top: t.space.s0 },
        width: t.stroke.strong,
        height: 'full',
        bg: t.colors.foreground,
      },
      tones: {
        warning: { bg: t.colors.warning },
        danger: { bg: t.colors.danger },
      },
    },
    reference: {
      base: {
        position: 'absolute',
        inset: { top: -t.space.s3, bottom: -t.space.s3 },
        margin: { left: -t.space.s2 },
        width: t.space.s4,
        bg: t.colors.foreground,
        borderWidth: { x: t.stroke.hairline },
        borderColor: t.colors.well,
      },
    },
    value: {
      base: {
        minWidth: inspectorValueW,
        flexShrink: t.space.s0,
        justifyContent: 'end',
        alignItems: 'center',
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
      },
      variants: {
        compact: {
          minWidth: compactValueW,
          margin: { left: t.space.s2 },
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
          fontWeight: t.fontWeight.medium,
        },
        inspector: {
          minWidth: inspectorValueW,
          textSize: t.fontSize.md,
          lineHeight: t.lineHeight.body,
        },
        standalone: {
          minWidth: t.space.s0,
          textSize: t.fontSize.title,
          lineHeight: t.lineHeight.title,
          fontWeight: t.fontWeight.semibold,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.foreground,
        },
      },
    },
    status: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        active: {
          textColor: t.colors.warning,
          fontWeight: t.fontWeight.semibold,
        },
      },
      compoundStates: {
        'neutral:active': { textColor: t.colors.foreground },
        'accent:active': { textColor: t.colors.accent },
        'info:active': { textColor: t.colors.info },
        'success:active': { textColor: t.colors.success },
        'warning:active': { textColor: t.colors.warning },
        'danger:active': { textColor: t.colors.danger },
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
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
    missing: {
      base: {
        width: inspectorTrackW,
        height: t.control.progressH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        borderWidth: { bottom: t.stroke.strong },
        borderColor: t.colors.unknown,
        borderStyle: 'dashed',
      },
      variants: {
        compact: {
          width: compactTrackW,
          height: t.control.sliderTrackH,
        },
        inspector: {
          width: inspectorTrackW,
          height: t.control.progressH,
        },
        standalone: {
          width: 'full',
          height: t.control.progressH,
          flexShrink: t.space.s1,
        },
      },
    },
  };
}
