/**
 * Neutral default skin for `scroll-area`.
 *
 * Permanently reserves 10px (compact) or 12px (regular) edge padding on the
 * viewport so revealing the well rail and ink thumb on pointer enter never
 * shifts content width. Thumb is 4/6px wide in edge color at rest, ink on
 * hover, cyan when active, and muted when disabled.
 */

import type { ComponentSkinParts, SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `scroll-area` part. */
export function buildNeutralScrollAreaSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        position: 'relative',
        width: 'full',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        overflowHidden: true,
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    viewport: {
      base: {
        width: 'full',
        padding: { top: t.space.s6, bottom: t.space.s6, left: t.space.s8, right: t.space.s12 },
        overflowHidden: true,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
      },
      densities: {
        compact: {
          padding: { top: t.space.s4, bottom: t.space.s4, left: t.space.s6, right: t.space.s10 },
        },
        regular: {
          padding: { top: t.space.s6, bottom: t.space.s6, left: t.space.s8, right: t.space.s12 },
        },
      },
      variants: {
        vertical: {},
        horizontal: {
          padding: { top: t.space.s6, right: t.space.s8, left: t.space.s8, bottom: t.space.s12 },
        },
      },
      states: {
        focused: {
          focusRing,
        },
        disabled: {
          cursor: 'not-allowed',
        },
      },
    },
    content: {
      base: {
        width: 'full',
        gap: t.space.s4,
      },
    },
    rail: {
      base: {
        position: 'absolute',
        inset: { top: t.space.s0, right: t.space.s0, bottom: t.space.s0 },
        width: t.space.s12,
        padding: { x: t.space.s3 },
        bg: t.colors.transparent,
        overflowHidden: true,
      },
      densities: {
        compact: {
          width: t.space.s10,
          padding: { x: t.space.s3 },
        },
        regular: {
          width: t.space.s12,
          padding: { x: t.space.s3 },
        },
      },
      variants: {
        vertical: {},
        horizontal: {
          inset: { left: t.space.s0, right: t.space.s0, bottom: t.space.s0 },
          width: 'full',
          height: t.space.s12,
          padding: { y: t.space.s3 },
        },
      },
      states: {
        highlighted: {
          bg: t.colors.well,
        },
        active: {
          bg: t.colors.well,
        },
        disabled: {
          bg: t.colors.transparent,
        },
      },
    },
    thumb: {
      base: {
        position: 'absolute',
        inset: { left: t.space.s3 },
        width: t.space.s6,
        minHeight: t.density.regular.discSize,
        bg: t.colors.edge,
        radius: t.radius.pill,
      },
      densities: {
        compact: {
          width: t.space.s4,
          minHeight: t.density.compact.discSize,
        },
        regular: {
          width: t.space.s6,
          minHeight: t.density.regular.discSize,
        },
      },
      variants: {
        vertical: {},
        horizontal: {
          inset: { top: t.space.s3 },
          height: t.space.s6,
          minWidth: t.density.regular.discSize,
        },
      },
      states: {
        highlighted: {
          bg: t.colors.foreground,
        },
        active: {
          bg: t.colors.accent,
        },
        disabled: {
          bg: t.colors.disabled,
        },
      },
    },
    spinner: {
      base: {
        position: 'absolute',
        inset: { top: t.space.s4, right: t.space.s16 },
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
    },
  };
}

function standardFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
  };
}
