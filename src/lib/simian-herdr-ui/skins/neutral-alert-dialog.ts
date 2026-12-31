/**
 * Neutral default skin rules for the `alert-dialog` component.
 *
 * Extends `buildNeutralDialogSkin` with high-consequence decision framing:
 * a distinct warning or danger header symbol badge, tone-accented panel border,
 * paired action wrappers (`cancelAction` and `confirmAction`), and a
 * high-contrast pending indicator for async confirmations.
 */

import type { ComponentSkinParts } from './contract.ts';
import { buildNeutralDialogSkin } from './neutral-dialog.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `alert-dialog`. */
export function buildNeutralAlertDialogSkin(t: KitTokens): ComponentSkinParts {
  const dialogParts = buildNeutralDialogSkin(t);

  return {
    ...dialogParts,
    root: {
      base: {
        width: 'full',
      },
    },
    panel: {
      ...dialogParts.panel,
      base: {
        ...dialogParts.panel?.base,
        borderColor: t.colors.danger,
      },
      tones: {
        neutral: { borderColor: t.colors.edge },
        accent: { borderColor: t.colors.accent },
        info: { borderColor: t.colors.info },
        success: { borderColor: t.colors.success },
        warning: { borderColor: t.colors.warning },
        danger: { borderColor: t.colors.danger },
      },
    },
    symbol: {
      base: {
        width: t.density.regular.discSize,
        height: t.density.regular.discSize,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        radius: t.radius.sm,
        bg: t.colors.dangerSubtle,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.danger,
        textColor: t.colors.danger,
        textSize: t.control.iconSm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.bold,
        glyph: {
          text: '✕',
          color: t.colors.danger,
          size: t.control.iconSm,
        },
      },
      densities: {
        compact: {
          width: t.density.compact.discSize,
          height: t.density.compact.discSize,
        },
        regular: {
          width: t.density.regular.discSize,
          height: t.density.regular.discSize,
        },
      },
      tones: {
        danger: {
          bg: t.colors.dangerSubtle,
          borderColor: t.colors.danger,
          textColor: t.colors.danger,
          glyph: { text: '✕', color: t.colors.danger, size: t.control.iconSm },
        },
        warning: {
          bg: t.colors.warningSubtle,
          borderColor: t.colors.warning,
          textColor: t.colors.warning,
          glyph: { text: '▲', color: t.colors.warning, size: t.control.iconSm },
        },
        info: {
          bg: t.colors.infoSubtle,
          borderColor: t.colors.info,
          textColor: t.colors.info,
          glyph: { text: 'ⓘ', color: t.colors.info, size: t.control.iconSm },
        },
        accent: {
          bg: t.colors.accentSubtle,
          borderColor: t.colors.accent,
          textColor: t.colors.accent,
          glyph: { text: '◈', color: t.colors.accent, size: t.control.iconSm },
        },
        success: {
          bg: t.colors.successSubtle,
          borderColor: t.colors.success,
          textColor: t.colors.success,
          glyph: { text: '✓', color: t.colors.success, size: t.control.iconSm },
        },
        neutral: {
          bg: t.colors.raised,
          borderColor: t.colors.borderStrong,
          textColor: t.colors.soft,
          glyph: { text: '●', color: t.colors.soft, size: t.control.iconSm },
        },
      },
    },
    cancelAction: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
      },
    },
    confirmAction: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accentForeground,
        },
      },
    },
  };
}
