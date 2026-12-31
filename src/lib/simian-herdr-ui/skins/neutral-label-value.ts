/**
 * Neutral default skin rules for the `label-value` component.
 *
 * Uses `KitTokens` exclusively: 14/16 px leading glyph with a 4 px gap,
 * soft control label (12/16 medium), foreground body value (13/19 regular)
 * with end alignment and truncation, soft caption unit (11/16 medium),
 * compact/regular density metrics, inline and stacked layouts, and readable
 * disabled state without fading values.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `label-value`. */
export function buildNeutralLabelValueSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        width: 'full',
        minHeight: t.density.regular.hitH,
        padding: { x: t.density.regular.rowInsetX, y: t.space.s4 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        textColor: t.colors.foreground,
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s2 },
          gap: t.space.s6,
        },
        regular: {
          minHeight: t.density.regular.hitH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s4 },
          gap: t.space.s8,
        },
      },
      variants: {
        inline: {
          alignItems: 'center',
          justifyContent: 'between',
        },
        stacked: {
          alignItems: 'stretch',
          justifyContent: 'start',
          gap: t.space.s2,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.foreground,
        },
      },
    },
    labelGroup: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        gap: t.space.s4,
      },
      variants: {
        stacked: {
          width: 'full',
          flexShrink: t.space.s1,
          minWidth: t.space.s0,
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
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      densities: {
        compact: {
          width: t.density.compact.glyph,
          height: t.density.compact.glyph,
          textSize: t.fontSize.xs,
          lineHeight: t.lineHeight.tight,
        },
        regular: {
          width: t.density.regular.glyph,
          height: t.density.regular.glyph,
          textSize: t.fontSize.sm,
          lineHeight: t.lineHeight.sm,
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
      states: {
        disabled: {
          textColor: t.colors.muted,
        },
      },
    },
    caption: {
      base: {
        minWidth: t.space.s0,
        truncate: true,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        disabled: {
          textColor: t.colors.muted,
        },
      },
    },
    valueGroup: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        alignItems: 'center',
        justifyContent: 'end',
        gap: t.space.s4,
      },
      variants: {
        inline: {
          flexGrow: t.space.s1,
          justifyContent: 'end',
        },
        stacked: {
          width: 'full',
          flexGrow: t.space.s0,
          justifyContent: 'start',
        },
      },
    },
    value: {
      base: {
        minWidth: t.space.s0,
        flexShrink: t.space.s1,
        truncate: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
      },
      tones: {
        neutral: { textColor: t.colors.foreground },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
      states: {
        disabled: {
          textColor: t.colors.foreground,
        },
      },
    },
    unit: {
      base: {
        flexShrink: t.space.s0,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        disabled: {
          textColor: t.colors.muted,
        },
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
