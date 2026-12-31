/**
 * Neutral default skin for `color-picker`.
 *
 * Styles the surface panel, side-by-side live swatch and monospace hex readout
 * column, RGB/HSL channel stack, roving-focus preset swatch strip, assertive
 * hex validation alert, and host capability note using `KitTokens` exclusively.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin part table for `color-picker`. */
export function buildNeutralColorPickerSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildColorPickerFocusRing(t);
  return {
    root: {
      base: {
        minWidth: t.space.s32 * 8,
        padding: t.space.s12,
        gap: t.space.s10,
        alignItems: 'stretch',
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.md,
      },
      densities: {
        compact: {
          minWidth: t.space.s32 * 7,
          padding: t.space.s8,
          gap: t.space.s6,
        },
        regular: {
          minWidth: t.space.s32 * 8,
          padding: t.space.s12,
          gap: t.space.s10,
        },
      },
      states: {
        readonly: {
          bg: t.colors.plate,
        },
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    previewRow: {
      base: {
        width: 'full',
        gap: t.space.s10,
        alignItems: 'center',
      },
      densities: {
        compact: {
          gap: t.space.s8,
        },
        regular: {
          gap: t.space.s10,
        },
      },
    },
    swatch: {
      base: {
        width: t.control.lgH + t.space.s12,
        height: t.control.lgH + t.space.s12,
        flexShrink: t.space.s0,
        bg: t.colors.accent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.borderStrong,
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          width: t.control.lgH,
          height: t.control.lgH,
        },
        regular: {
          width: t.control.lgH + t.space.s12,
          height: t.control.lgH + t.space.s12,
        },
      },
      states: {
        invalid: {
          borderColor: t.colors.danger,
        },
      },
    },
    readoutCol: {
      base: {
        flexGrow: t.space.s1,
        flexShrink: t.space.s1,
        minWidth: t.space.s0,
        gap: t.space.s4,
        alignItems: 'stretch',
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
    hexField: {
      base: {
        width: 'full',
        minWidth: t.space.s0,
        fontFamily: READOUT_FONT,
      },
    },
    metaReadout: {
      base: {
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
        fontWeight: t.fontWeight.medium,
        fontFamily: READOUT_FONT,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    channels: {
      base: {
        width: 'full',
        gap: t.space.s4,
        alignItems: 'stretch',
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
    presets: {
      base: {
        gap: t.space.s6,
        padding: { y: t.space.s2 },
        alignItems: 'center',
      },
      densities: {
        compact: {
          gap: t.space.s4,
        },
        regular: {
          gap: t.space.s6,
        },
      },
    },
    presetSwatch: {
      base: {
        position: 'relative',
        width: t.density.regular.discSize,
        height: t.density.regular.discSize,
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.borderStrong,
        radius: t.radius.sm,
        cursor: 'pointer',
        hover: {
          borderColor: t.colors.foreground,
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
      states: {
        checked: {
          borderWidth: t.stroke.strong,
          borderColor: t.colors.foreground,
        },
        focused: {
          focusRing,
        },
        readonly: {
          cursor: 'default',
          hover: null,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
        },
      },
    },
    error: {
      base: {
        textColor: t.colors.danger,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
    },
    hostNote: {
      base: {
        textColor: t.colors.dim,
        textSize: t.fontSize.nano,
        lineHeight: t.lineHeight.tight,
      },
    },
  };
}

function buildColorPickerFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    radius: t.radius.sm,
  };
}
