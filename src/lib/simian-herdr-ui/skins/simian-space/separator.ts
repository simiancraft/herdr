import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';

export function separator(t: KitTokens): ComponentSkinParts {
  const { compact, regular } = t.density;
  const rule = {
    base: { bg: t.colors.rule, flexGrow: 1 },
    variants: {
      horizontal: { height: t.stroke.hairline },
      vertical: { width: t.stroke.hairline },
    },
  };
  const horizontal = (x: number) => ({ width: 'full', padding: { x } }) as const;
  const vertical = (y: number) => ({ height: 'full', padding: { y } }) as const;
  return {
    root: {
      base: { alignItems: 'center', gap: t.space.s8 },
      variants: {
        horizontal: { width: 'full' },
        vertical: { height: 'full' },
        'horizontal-inset-compact': horizontal(compact.rowInsetX),
        'horizontal-inset-regular': horizontal(regular.rowInsetX),
        'vertical-inset-compact': vertical(compact.rowInsetX),
        'vertical-inset-regular': vertical(regular.rowInsetX),
      },
    },
    leadingRule: rule,
    trailingRule: rule,
    caption: {
      base: {
        flexShrink: 0,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
    },
  };
}
