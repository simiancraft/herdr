import type { ComponentSkinParts } from '../contract.ts';
import { HEADING_FONT, type KitTokens } from '../tokens.ts';

export function panel(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { regular, compact },
  } = t;
  const rule = t.stroke.hairline;
  const band = {
    width: 'full',
    alignItems: 'center',
    justifyContent: 'between',
    gap: s.s8,
    padding: { x: regular.rowInsetX, y: s.s10 },
    bg: c.plate,
    borderColor: c.rule,
  } as const;
  const densities = { compact: { padding: { x: compact.rowInsetX, y: s.s8 } } };
  return {
    root: {
      base: {
        width: 'full',
        bg: c.glass,
        borderWidth: rule,
        borderColor: c.rule,
      },
      variants: {
        overlay: { bg: c.surface, borderColor: c.edge, shadow: 'md' },
      },
      states: { selected: { edgeRules: { left: { width: t.stroke.strong, color: c.accent } } } },
    },
    header: { base: { ...band, borderWidth: { bottom: rule } }, densities },
    heading: {
      base: {
        minWidth: 0,
        flexGrow: 1,
        truncate: 'end',
        fontFamily: HEADING_FONT,
        textSize: t.fontSize.xl,
        lineHeight: t.lineHeight.heading,
        textColor: c.foreground,
      },
    },
    utilities: {
      base: { flexShrink: 0, alignItems: 'center', justifyContent: 'end', gap: s.s6 },
      densities: { compact: { gap: s.s4 } },
    },
    body: {
      base: {
        width: 'full',
        padding: regular.rowInsetX,
        gap: s.s16,
        textColor: c.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: { compact: { padding: compact.rowInsetX } },
    },
    footer: {
      base: {
        ...band,
        borderWidth: { top: rule },
        textColor: c.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
      densities,
    },
  };
}
