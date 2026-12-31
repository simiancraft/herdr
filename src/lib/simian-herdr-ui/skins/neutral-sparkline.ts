/**
 * Neutral default skin rules for the headless `sparkline` component.
 *
 * Styles the inline sparkline row, framed vector plot well, monospace value
 * and unit readout, non-color trend glyph variants (`up`, `down`, and `flat`),
 * and empty sample fallback badge using `KitTokens` exclusively.
 */

import type { ComponentSkinParts } from './contract.ts';
import { HEADING_FONT, type KitTokens, READOUT_FONT } from './tokens.ts';

const LABEL_MIN_WIDTH_COMPACT = 76;
const LABEL_MIN_WIDTH_REGULAR = 96;
const READOUT_MIN_WIDTH_COMPACT = 64;
const READOUT_MIN_WIDTH_REGULAR = 76;

/** Builds the neutral skin part map for `sparkline`. */
export function buildNeutralSparklineSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        alignItems: 'center',
        gap: t.space.s8,
        padding: { x: t.space.s8, y: t.space.s4 },
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          gap: t.space.s6,
          padding: { x: t.space.s6, y: t.space.s2 },
        },
        regular: {
          gap: t.space.s8,
          padding: { x: t.space.s8, y: t.space.s4 },
        },
      },
    },
    label: {
      base: {
        minWidth: LABEL_MIN_WIDTH_REGULAR,
        flexShrink: t.space.s1,
        fontFamily: HEADING_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        truncate: 'end',
      },
      densities: {
        compact: {
          minWidth: LABEL_MIN_WIDTH_COMPACT,
          textSize: t.fontSize.xs,
        },
        regular: {
          minWidth: LABEL_MIN_WIDTH_REGULAR,
          textSize: t.fontSize.sm,
        },
      },
    },
    plotFrame: {
      base: {
        position: 'relative',
        flexShrink: t.space.s0,
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.xs,
        overflowHidden: true,
      },
    },
    readoutGroup: {
      base: {
        minWidth: READOUT_MIN_WIDTH_REGULAR,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'end',
        gap: t.space.s3,
      },
      densities: {
        compact: {
          minWidth: READOUT_MIN_WIDTH_COMPACT,
          gap: t.space.s2,
        },
        regular: {
          minWidth: READOUT_MIN_WIDTH_REGULAR,
          gap: t.space.s3,
        },
      },
    },
    trendGlyph: {
      base: {
        flexShrink: t.space.s0,
        fontFamily: READOUT_FONT,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
        fontWeight: t.fontWeight.semibold,
      },
      variants: {
        up: {
          textColor: t.colors.success,
        },
        down: {
          textColor: t.colors.danger,
        },
        flat: {
          textColor: t.colors.muted,
        },
      },
    },
    value: {
      base: {
        flexShrink: t.space.s0,
        fontFamily: READOUT_FONT,
        textColor: t.colors.foreground,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.semibold,
      },
    },
    unit: {
      base: {
        flexShrink: t.space.s0,
        fontFamily: READOUT_FONT,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
    },
    empty: {
      base: {
        padding: { x: t.space.s6, y: t.space.s2 },
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.xs,
        fontFamily: READOUT_FONT,
        textColor: t.colors.unknown,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
      densities: {
        compact: {
          padding: { x: t.space.s4, y: t.space.s1 },
        },
        regular: {
          padding: { x: t.space.s6, y: t.space.s2 },
        },
      },
    },
  };
}
