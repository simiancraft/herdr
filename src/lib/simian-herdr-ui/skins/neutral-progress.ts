/**
 * Neutral skin rule set for the `progress` component.
 *
 * Uses `KitTokens` exclusively: 4px compact and 6px regular track wells,
 * tone-mapped horizontal fill, reduced-motion-safe indeterminate segment loop,
 * and legible disabled and unavailable value text without fading containers.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin rules for every `progress` part. */
export function buildNeutralProgressSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        width: 'full',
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
    header: {
      base: {
        width: 'full',
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'end',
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
    label: {
      base: {
        flexGrow: t.space.s1,
        truncate: true,
        textColor: t.colors.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    value: {
      base: {
        flexShrink: t.space.s0,
        textColor: t.colors.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        fontWeight: t.fontWeight.medium,
      },
      variants: {
        determinate: {
          textColor: t.colors.foreground,
        },
        indeterminate: {
          textColor: t.colors.soft,
        },
        unavailable: {
          textColor: t.colors.unknown,
        },
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    track: {
      base: {
        position: 'relative',
        width: 'full',
        height: t.control.progressH,
        bg: t.colors.well,
        radius: t.radius.pill,
        overflowHidden: true,
        alignItems: 'center',
      },
      densities: {
        compact: {
          height: t.space.s4,
        },
        regular: {
          height: t.control.progressH,
        },
      },
    },
    fill: {
      base: {
        transitions: [{ property: 'width', duration: t.motion.normalMs, easing: 'ease-out' }],
        height: 'full',
        bg: t.colors.accent,
        radius: t.radius.pill,
      },
      tones: {
        neutral: {
          bg: t.colors.soft,
        },
        accent: {
          bg: t.colors.accent,
        },
        info: {
          bg: t.colors.info,
        },
        success: {
          bg: t.colors.success,
        },
        warning: {
          bg: t.colors.warning,
        },
        danger: {
          bg: t.colors.danger,
        },
      },
      states: {
        indeterminate: {
          position: 'absolute',
          inset: {
            top: t.space.s0,
            bottom: t.space.s0,
            left: t.space.s0,
          },
          width: t.space.s32,
          loops: [
            {
              property: 'left',
              from: t.space.s0,
              to: t.space.s32,
              period: t.motion.cycleMs,
              easing: 'ease-in-out',
            },
          ],
        },
        disabled: {
          bg: t.colors.disabled,
        },
      },
    },
  };
}
