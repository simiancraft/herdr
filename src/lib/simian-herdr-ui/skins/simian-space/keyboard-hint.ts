import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';

export function keyboardHint(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s, density: d } = t;
  const disabled = { textColor: c.disabled };
  const caption = { textSize: t.fontSize.xs, lineHeight: t.lineHeight.sm };
  const key = (size: number, x: number) => ({ minHeight: size, minWidth: size, padding: { x } });
  return {
    root: { base: { gap: s.s6, alignItems: 'center' } },
    keys: { base: { gap: s.s4, alignItems: 'center', flexShrink: 0 } },
    keycap: {
      base: {
        ...key(d.regular.discSize, s.s6),
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        bg: c.well,
        borderWidth: t.stroke.hairline,
        borderColor: c.edge,
        radius: t.radius.none,
        textColor: c.foreground,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      densities: { compact: key(d.compact.discSize, s.s4) },
      states: { disabled: { ...disabled, borderColor: c.rule } },
    },
    joiner: { base: { ...caption, textColor: c.muted }, states: { disabled } },
    action: { base: { ...caption, textColor: c.soft }, states: { disabled } },
  };
}
