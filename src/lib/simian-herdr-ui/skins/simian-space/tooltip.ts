import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame } from './shared.ts';

export function tooltip(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s } = t;
  const control = { textSize: t.fontSize.sm, lineHeight: t.lineHeight.sm, textColor: c.foreground };
  return {
    root: { base: { position: 'relative', alignItems: 'center' } },
    anchor: {
      base: { ...control, alignItems: 'center', justifyContent: 'center' },
      states: {
        focused: { focusRing: { ...frame(t), inset: 0 } },
        disabled: { textColor: c.disabled },
      },
    },
    surface: {
      base: {
        ...control,
        position: 'absolute',
        width: 264,
        maxWidth: 320,
        padding: s.s8,
        bg: c.plate,
        borderWidth: t.stroke.hairline,
        borderColor: c.edge,
        radius: t.radius.none,
        cursor: 'default',
      },
      densities: { compact: { width: 240, maxWidth: 280, padding: s.s6 } },
      sizes: { xs: { width: s.s32 + s.s24 }, sm: { width: 144 } },
      variants: {
        top: { inset: { left: 0 }, margin: { bottom: s.s6 } },
        bottom: { inset: { left: 0 }, margin: { top: s.s6 } },
        left: { inset: { top: 0 }, margin: { right: s.s6 } },
        right: { inset: { top: 0 }, margin: { left: s.s6 } },
      },
    },
  };
}
