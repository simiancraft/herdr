/**
 * Neutral default skin rules for the `image-cropper` component.
 *
 * Uses `KitTokens` exclusively to style the surface container, aspect preset
 * toolbar, stage-and-preview workspace, focusable crop frame, SE resize handle,
 * clipped live preview viewport, monospace coordinate readout, host capability
 * note, and ruled action footer.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

const HANDLE_SIZE_COMPACT = 10;
const HANDLE_SIZE_REGULAR = 12;

/** Builds the neutral skin part table for `image-cropper`. */
export function buildNeutralImageCropperSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = buildCropperFocusRing(t);
  return {
    root: {
      base: {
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
          padding: t.space.s8,
          gap: t.space.s6,
        },
        regular: {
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
    toolbar: {
      base: {
        width: 'full',
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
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
    workspace: {
      base: {
        width: 'full',
        gap: t.space.s12,
        alignItems: 'start',
      },
      densities: {
        compact: {
          gap: t.space.s8,
        },
        regular: {
          gap: t.space.s12,
        },
      },
    },
    stage: {
      base: {
        position: 'relative',
        flexShrink: t.space.s0,
        overflowHidden: true,
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.xs,
      },
    },
    cropFrame: {
      base: {
        position: 'absolute',
        overflowHidden: true,
        bg: t.colors.transparent,
        borderWidth: t.stroke.strong,
        borderColor: t.colors.accent,
        cursor: 'pointer',
      },
      states: {
        active: {
          borderColor: t.colors.foreground,
        },
        focused: {
          focusRing,
        },
        readonly: {
          borderColor: t.colors.soft,
          cursor: 'default',
        },
        disabled: {
          borderColor: t.colors.disabled,
          cursor: 'not-allowed',
        },
      },
    },
    resizeHandle: {
      base: {
        position: 'absolute',
        width: HANDLE_SIZE_REGULAR,
        height: HANDLE_SIZE_REGULAR,
        inset: { right: t.space.s0, bottom: t.space.s0 },
        bg: t.colors.accent,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.accentForeground,
        cursor: 'pointer',
        hover: {
          bg: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          width: HANDLE_SIZE_COMPACT,
          height: HANDLE_SIZE_COMPACT,
        },
        regular: {
          width: HANDLE_SIZE_REGULAR,
          height: HANDLE_SIZE_REGULAR,
        },
      },
      states: {
        active: {
          bg: t.colors.foreground,
        },
        disabled: {
          bg: t.colors.disabled,
          cursor: 'not-allowed',
          hover: null,
        },
      },
    },
    previewPane: {
      base: {
        flexShrink: t.space.s0,
        gap: t.space.s8,
        alignItems: 'start',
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
    previewViewport: {
      base: {
        position: 'relative',
        overflowHidden: true,
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.borderStrong,
        radius: t.radius.xs,
      },
      states: {
        selected: {
          borderColor: t.colors.success,
        },
      },
    },
    readout: {
      base: {
        gap: t.space.s6,
        alignItems: 'center',
        fontFamily: READOUT_FONT,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        selected: {
          textColor: t.colors.foreground,
        },
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    hostNote: {
      base: {
        textColor: t.colors.dim,
        textSize: t.fontSize.nano,
        lineHeight: t.lineHeight.tight,
      },
    },
    footer: {
      base: {
        width: 'full',
        padding: { top: t.space.s8 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'end',
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.rule,
      },
      densities: {
        compact: {
          padding: { top: t.space.s6 },
          gap: t.space.s6,
        },
        regular: {
          padding: { top: t.space.s8 },
          gap: t.space.s8,
        },
      },
    },
  };
}

function buildCropperFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    radius: t.radius.none,
  };
}
