/**
 * Neutral default skin rules for the `alert` component.
 *
 * Uses `KitTokens` exclusively: plate reading surface, 2px left tone edge rule,
 * matching 16px leading tone mark with a distinct glyph per tone, 10px compact
 * and 12px regular padding, title ink heading, and soft body ink message.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `alert`. */
export function buildNeutralAlertSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        width: 'full',
        padding: t.space.s12,
        gap: t.space.s10,
        alignItems: 'start',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.rule,
        radius: t.radius.sm,
        edgeRules: {
          left: { width: t.stroke.strong, color: t.colors.info },
        },
      },
      densities: {
        compact: {
          padding: t.space.s10,
          gap: t.space.s8,
        },
        regular: {
          padding: t.space.s12,
          gap: t.space.s10,
        },
      },
      tones: {
        info: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.info },
          },
        },
        accent: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
        },
        success: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.success },
          },
        },
        warning: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.warning },
          },
        },
        danger: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.danger },
          },
        },
        neutral: {
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.soft },
          },
        },
      },
    },
    toneMark: {
      base: {
        width: t.control.iconMd,
        height: t.control.iconMd,
        margin: { top: t.space.s2 },
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.info,
        textSize: t.control.iconMd,
        lineHeight: t.lineHeight.sm,
        glyph: {
          text: 'ⓘ',
          color: t.colors.info,
          size: t.control.iconMd,
        },
      },
      tones: {
        info: {
          textColor: t.colors.info,
          glyph: { text: 'ⓘ', color: t.colors.info, size: t.control.iconMd },
        },
        accent: {
          textColor: t.colors.accent,
          glyph: { text: '◈', color: t.colors.accent, size: t.control.iconMd },
        },
        success: {
          textColor: t.colors.success,
          glyph: { text: '✓', color: t.colors.success, size: t.control.iconMd },
        },
        warning: {
          textColor: t.colors.warning,
          glyph: { text: '▲', color: t.colors.warning, size: t.control.iconMd },
        },
        danger: {
          textColor: t.colors.danger,
          glyph: { text: '✕', color: t.colors.danger, size: t.control.iconMd },
        },
        neutral: {
          textColor: t.colors.soft,
          glyph: { text: '●', color: t.colors.soft, size: t.control.iconMd },
        },
      },
    },
    content: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        gap: t.space.s4,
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
    heading: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        textColor: t.colors.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
        fontWeight: t.fontWeight.semibold,
      },
    },
    message: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.regular,
      },
    },
    actions: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        gap: t.space.s8,
      },
      densities: {
        compact: {
          gap: t.space.s6,
        },
        regular: {
          gap: t.space.s8,
        },
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: t.control.iconMd,
        minHeight: t.lineHeight.title,
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
      tones: {
        info: {
          textColor: t.colors.info,
          pendingIndicator: { color: t.colors.info },
        },
        accent: {
          textColor: t.colors.accent,
          pendingIndicator: { color: t.colors.accent },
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
        neutral: {
          textColor: t.colors.soft,
          pendingIndicator: { color: t.colors.soft },
        },
      },
    },
  };
}
