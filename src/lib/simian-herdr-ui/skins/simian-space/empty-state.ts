import type { ComponentSkinParts } from '../contract.ts';
import { HEADING_FONT, type KitTokens } from '../tokens.ts';

export function emptyState(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s } = t;
  const center = { alignItems: 'center', justifyContent: 'center' } as const;
  return {
    root: {
      base: {
        ...center,
        width: 'full',
        gap: s.s6,
        padding: { x: s.s20, y: s.s24 },
        bg: c.transparent,
      },
      densities: { compact: { padding: { x: s.s12, y: s.s16 } } },
    },
    heading: {
      base: {
        fontFamily: HEADING_FONT,
        ...center,
        textColor: c.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
      },
      densities: { compact: { textSize: t.fontSize.md, lineHeight: t.lineHeight.body } },
      tones: {
        accent: { textColor: c.accent },
        info: { textColor: c.info },
        warning: { textColor: c.warning },
        success: { textColor: c.success },
        danger: { textColor: c.danger },
      },
    },
    reason: {
      base: {
        fontFamily: HEADING_FONT,
        ...center,
        minWidth: 0,
        textColor: c.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: { compact: { textSize: t.fontSize.sm, lineHeight: t.lineHeight.sm } },
    },
    action: { base: { ...center, margin: { top: s.s6 }, gap: s.s8 } },
  };
}
