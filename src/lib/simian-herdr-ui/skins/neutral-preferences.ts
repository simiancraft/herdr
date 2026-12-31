/**
 * Neutral default skin rules for the composed `preferences` component.
 *
 * Uses `KitTokens` exclusively for its minimal structural slots (`root`,
 * `groupBody`, `settingRow`, and `dirtyIndicator`); all interactive chrome
 * inherits styling from the composed kit primitives.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** Builds the neutral skin part table for `preferences`. */
export function buildNeutralPreferencesSkin(t: KitTokens): ComponentSkinParts {
  return {
    root: {
      base: {
        width: 'full',
      },
    },
    groupBody: {
      base: {
        width: 'full',
        gap: t.space.s12,
        padding: { top: t.space.s8 },
      },
      densities: {
        compact: {
          gap: t.space.s8,
          padding: { top: t.space.s6 },
        },
        regular: {
          gap: t.space.s12,
          padding: { top: t.space.s8 },
        },
      },
    },
    settingRow: {
      base: {
        width: 'full',
        gap: t.space.s6,
        padding: { x: t.space.s8, y: t.space.s6 },
        radius: t.radius.sm,
      },
      densities: {
        compact: {
          gap: t.space.s4,
          padding: { x: t.space.s6, y: t.space.s4 },
        },
        regular: {
          gap: t.space.s6,
          padding: { x: t.space.s8, y: t.space.s6 },
        },
      },
      states: {
        active: {
          bg: t.colors.warningSubtle,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.warning },
          },
        },
        invalid: {
          bg: t.colors.dangerSubtle,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.danger },
          },
        },
      },
      whenStates: [
        {
          all: ['invalid'],
          style: {
            bg: t.colors.dangerSubtle,
            edgeRules: {
              left: { width: t.stroke.strong, color: t.colors.danger },
            },
          },
        },
      ],
    },
    dirtyIndicator: {
      base: {
        padding: { x: t.space.s6, y: t.space.s2 },
        bg: t.colors.warningSubtle,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.warning,
        radius: t.radius.xs,
        textColor: t.colors.warning,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: {
        compact: {
          padding: { x: t.space.s4, y: t.space.s1 },
          lineHeight: t.lineHeight.tight,
        },
        regular: {
          padding: { x: t.space.s6, y: t.space.s2 },
          lineHeight: t.lineHeight.sm,
        },
      },
    },
  };
}
