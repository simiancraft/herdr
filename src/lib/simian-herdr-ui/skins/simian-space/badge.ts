import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { pending } from './shared.ts';

export function badge(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s } = t;
  const slot = {
    width: t.control.iconXs,
    height: t.control.iconXs,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  const unknown = { textColor: c.unknown };
  const reserved = { minWidth: s.s24 };
  return {
    root: {
      base: {
        minHeight: s.s24,
        padding: { x: s.s6, y: s.s2 },
        gap: s.s4,
        alignItems: 'center',
        justifyContent: 'center',
        bg: c.plate,
        radius: t.radius.none,
        textColor: c.foreground,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: { compact: { minHeight: s.s20 } },
    },
    symbol: {
      base: { ...slot, textColor: c.soft, lineHeight: t.control.iconXs },
      variants: { unknown },
      tones: {
        accent: { textColor: c.accent },
        info: { textColor: c.info },
        success: { textColor: c.success },
        warning: { textColor: c.warning },
        danger: { textColor: c.danger },
      },
    },
    count: {
      base: { flexShrink: 0, alignItems: 'center', justifyContent: 'end', textColor: c.foreground },
      variants: {
        reserved,
        'unknown-reserved': { ...reserved, ...unknown },
        'unknown-unreserved': unknown,
      },
    },
    spinner: {
      base: {
        ...slot,
        textColor: c.soft,
        pendingIndicator: {
          ...pending(t).base.pendingIndicator,
          size: t.control.iconXs,
          color: c.soft,
        },
      },
    },
  };
}
