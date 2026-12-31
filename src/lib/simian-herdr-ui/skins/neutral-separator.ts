/**
 * Neutral default skin rules for the `separator` component.
 *
 * Renders a 1px structural hairline rule across the available axis, optional
 * density-aware inset (10px compact, 12px regular), and a soft xs caption
 * breaking the rule with an 8px clear gap on either side.
 */

import type { ComponentSkinParts } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/**
 * Builds the neutral skin part table for `separator`.
 */
export function buildNeutralSeparatorSkin(t: KitTokens): ComponentSkinParts {
  const rulePart = {
    base: {
      bg: t.colors.rule,
      flexGrow: t.space.s1,
    },
    variants: {
      horizontal: {
        width: 'full' as const,
        height: t.stroke.hairline,
      },
      vertical: {
        width: t.stroke.hairline,
        height: 'full' as const,
      },
    },
  };

  return {
    root: {
      base: {
        alignItems: 'center',
        gap: t.space.s8,
      },
      variants: {
        horizontal: {
          width: 'full',
        },
        vertical: {
          height: 'full',
        },
        'horizontal-inset': {
          width: 'full',
          padding: { x: t.density.regular.rowInsetX },
        },
        'horizontal-inset-compact': {
          width: 'full',
          padding: { x: t.density.compact.rowInsetX },
        },
        'horizontal-inset-regular': {
          width: 'full',
          padding: { x: t.density.regular.rowInsetX },
        },
        'vertical-inset': {
          height: 'full',
          padding: { y: t.density.regular.rowInsetX },
        },
        'vertical-inset-compact': {
          height: 'full',
          padding: { y: t.density.compact.rowInsetX },
        },
        'vertical-inset-regular': {
          height: 'full',
          padding: { y: t.density.regular.rowInsetX },
        },
      },
    },
    leadingRule: rulePart,
    caption: {
      base: {
        flexShrink: t.space.s0,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
    },
    trailingRule: rulePart,
  };
}
