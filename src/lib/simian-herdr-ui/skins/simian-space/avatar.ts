import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';

export function avatar(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s, density: d, fontSize: f } = t;
  const center = { alignItems: 'center', justifyContent: 'center' } as const;
  const square = (size: number) => ({ width: size, height: size });
  const variants = { circle: { radius: t.radius.pill } };
  const face = { ...center, width: 'full', height: 'full', overflowHidden: true } as const;
  const initial = (textSize: number, lineHeight: number) => ({ textSize, lineHeight });
  const small = initial(f.sm, t.lineHeight.tight);
  const normal = initial(f.title, t.lineHeight.sm);
  return {
    root: {
      base: {
        ...center,
        ...square(d.regular.discSize),
        position: 'relative',
        flexShrink: 0,
        bg: c.well,
        borderWidth: t.stroke.hairline,
        borderColor: c.edge,
      },
      variants,
      densities: { compact: square(d.compact.discSize) },
      sizes: { xs: square(s.s16), sm: square(s.s20), md: square(s.s24), lg: square(s.s32) },
      states: { disabled: { borderColor: c.rule } },
    },
    image: { base: face, variants },
    fallback: {
      base: { ...face, ...normal, textColor: c.foreground, fontWeight: t.fontWeight.medium },
      variants,
      densities: { compact: small },
      sizes: {
        xs: initial(f.nano, t.lineHeight.tight),
        sm: small,
        md: normal,
        lg: initial(f.xl, t.lineHeight.title),
      },
      states: { disabled: { textColor: c.unknown } },
    },
    mark: {
      base: {
        ...center,
        ...square(s.s12),
        position: 'absolute',
        inset: { right: -s.s4, bottom: -s.s4 },
        radius: t.radius.pill,
        borderWidth: t.stroke.hairline,
        borderColor: c.well,
        bg: c.unknown,
        textColor: c.well,
        textSize: f.nano,
        fontWeight: t.fontWeight.bold,
      },
      densities: { compact: square(s.s10) },
      sizes: { xs: square(s.s8), sm: square(s.s10), md: square(s.s12), lg: square(s.s14) },
      tones: {
        accent: { bg: c.accent },
        success: { bg: c.success },
        info: { bg: c.info },
        warning: { bg: c.warning },
        danger: { bg: c.danger },
      },
    },
  };
}
