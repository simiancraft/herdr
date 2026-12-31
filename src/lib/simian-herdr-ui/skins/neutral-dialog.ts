/**
 * Neutral default skin rules for the `dialog` component.
 *
 * Uses `KitTokens` exclusively: a translucent veil backdrop, opaque modal panel
 * surface with a 1px edge border and elevation, plate header band, soft-ink
 * description, padded body section, 1px-ruled footer bar, and reserved inset
 * focus rings on both the invoking trigger and the close button.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

const DIALOG_MAX_WIDTH_XS = 320;
const DIALOG_MAX_WIDTH_SM = 380;
const DIALOG_MAX_WIDTH_MD = 480;
const DIALOG_MAX_WIDTH_LG = 600;

/** Builds the neutral skin part table for `dialog`. */
export function buildNeutralDialogSkin(t: KitTokens): ComponentSkinParts {
  const focusRing: SkinFocusRingSpec = {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    inset: t.space.s0,
    radius: t.radius.sm,
  };

  return {
    root: {
      base: {
        width: 'full',
        gap: t.space.s8,
      },
    },
    trigger: {
      base: {
        height: t.density.regular.hitH,
        padding: { x: t.density.regular.insetX },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.borderStrong,
        },
        active: {
          bg: t.colors.press,
        },
      },
      densities: {
        compact: {
          height: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
        },
        regular: {
          height: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
        },
      },
      states: {
        open: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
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
    veil: {
      base: {
        width: 'full',
        flexGrow: t.space.s1,
        padding: t.space.s20,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.veil,
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          padding: t.space.s12,
        },
        regular: {
          padding: t.space.s20,
        },
      },
    },
    panel: {
      base: {
        width: 'full',
        maxWidth: DIALOG_MAX_WIDTH_MD,
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.sm,
        overflowHidden: true,
        shadow: 'lg',
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      sizes: {
        xs: { maxWidth: DIALOG_MAX_WIDTH_XS },
        sm: { maxWidth: DIALOG_MAX_WIDTH_SM },
        md: { maxWidth: DIALOG_MAX_WIDTH_MD },
        lg: { maxWidth: DIALOG_MAX_WIDTH_LG },
      },
      tones: {
        neutral: {},
        accent: { borderColor: t.colors.accent },
        info: { borderColor: t.colors.info },
        success: { borderColor: t.colors.success },
        warning: { borderColor: t.colors.warning },
        danger: { borderColor: t.colors.danger },
      },
    },
    header: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.plate,
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        },
      },
    },
    title: {
      base: {
        flexGrow: t.space.s1,
        minWidth: t.space.s0,
        truncate: 'end',
        textColor: t.colors.foreground,
        textSize: t.fontSize.lg,
        lineHeight: t.lineHeight.lg,
        fontWeight: t.fontWeight.semibold,
      },
    },
    description: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, top: t.space.s12, bottom: t.space.s0 },
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, top: t.space.s10, bottom: t.space.s0 },
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, top: t.space.s12, bottom: t.space.s0 },
        },
      },
    },
    body: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
        gap: t.space.s12,
        bg: t.colors.surface,
        textColor: t.colors.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s10 },
          gap: t.space.s10,
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s12 },
          gap: t.space.s12,
        },
      },
    },
    footer: {
      base: {
        width: 'full',
        padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'end',
        bg: t.colors.plate,
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.rule,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      densities: {
        compact: {
          padding: { x: t.density.compact.rowInsetX, y: t.space.s8 },
          gap: t.space.s6,
        },
        regular: {
          padding: { x: t.density.regular.rowInsetX, y: t.space.s10 },
          gap: t.space.s8,
        },
      },
    },
    close: {
      base: {
        width: t.density.regular.hitH,
        height: t.density.regular.hitH,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.transparent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.transparent,
        radius: t.radius.sm,
        textColor: t.colors.muted,
        textSize: t.fontSize.lg,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.border,
          textColor: t.colors.foreground,
        },
        active: {
          bg: t.colors.press,
        },
      },
      densities: {
        compact: {
          width: t.density.compact.hitH,
          height: t.density.compact.hitH,
        },
        regular: {
          width: t.density.regular.hitH,
          height: t.density.regular.hitH,
        },
      },
      states: {
        focused: {
          focusRing,
        },
      },
    },
  };
}
