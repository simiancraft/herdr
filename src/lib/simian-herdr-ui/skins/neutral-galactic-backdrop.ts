/**
 * Neutral default skin for `galactic-backdrop`.
 *
 * Styles the clipped backdrop viewport, crossfade stages, optional contrast
 * veil, and monospace instrumentation HUD using `KitTokens` exclusively.
 */

import type { ComponentSkinParts } from './contract.ts';
import { type KitTokens, READOUT_FONT } from './tokens.ts';

/** Builds the neutral skin rules for every `galactic-backdrop` part. */
export function buildNeutralGalacticBackdropSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        position: 'relative',
        width: 'full',
        height: 'full',
        overflowHidden: true,
        bg: t.colors.well,
      },
      variants: {
        ambient: {},
        framed: {
          borderWidth: t.stroke.hairline,
          borderColor: t.colors.border,
          radius: t.radius.sm,
        },
      },
    },
    stage: {
      base: {
        position: 'absolute',
        inset: t.space.s0,
        overflowHidden: true,
        opacity: t.opacity.full,
      },
    },
    outgoing: {
      base: {
        position: 'absolute',
        inset: t.space.s0,
        overflowHidden: true,
        opacity: t.opacity.full,
      },
    },
    layer: {
      base: {
        position: 'absolute',
        inset: t.space.s0,
        overflowHidden: true,
      },
    },
    shootingStars: {
      base: {
        position: 'absolute',
        inset: t.space.s0,
        overflowHidden: true,
      },
    },
    veil: {
      base: {
        position: 'absolute',
        inset: t.space.s0,
        bg: t.colors.veil,
        opacity: t.opacity.glow,
      },
      variants: {
        ambient: {
          opacity: t.opacity.subtle,
        },
        framed: {
          opacity: t.opacity.subtle,
        },
      },
    },
    hud: {
      base: {
        position: 'absolute',
        inset: { left: t.space.s10, bottom: t.space.s10 },
        padding: { x: t.space.s10, y: t.space.s6 },
        gap: t.space.s8,
        alignItems: 'center',
        bg: t.colors.plate,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.xs,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.tight,
        fontFamily: READOUT_FONT,
      },
      densities: {
        compact: {
          inset: { left: t.space.s6, bottom: t.space.s6 },
          padding: { x: t.space.s8, y: t.space.s4 },
          gap: t.space.s6,
          textSize: t.fontSize.nano,
        },
        regular: {
          inset: { left: t.space.s10, bottom: t.space.s10 },
          padding: { x: t.space.s10, y: t.space.s6 },
          gap: t.space.s8,
          textSize: t.fontSize.xs,
        },
      },
      states: {
        busy: {
          borderColor: t.colors.accent,
          textColor: t.colors.foreground,
        },
      },
    },
  };
}
