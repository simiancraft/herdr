import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame } from './shared.ts';

export function radio(t: KitTokens): ComponentSkinParts {
  const { colors: c, density: d, space: s } = t;
  const disc = (size: number) => ({ width: size, height: size, radius: t.radius.pill });
  const disabled = { textColor: c.disabled };
  return {
    root: {
      base: { gap: s.s4, alignItems: 'stretch' },
      variants: { horizontal: { gap: s.s8, alignItems: 'center' } },
    },
    item: {
      base: {
        minHeight: d.regular.hitH,
        padding: { x: d.regular.insetX, y: s.s6 },
        gap: s.s6,
        alignItems: 'center',
        bg: c.plate,
        textColor: c.soft,
        cursor: 'pointer',
        hover: { bg: c.hover, textColor: c.foreground },
        active: { bg: c.press, textColor: c.foreground },
      },
      densities: {
        compact: { minHeight: d.compact.hitH, padding: { x: d.compact.insetX, y: s.s4 } },
      },
      states: {
        checked: { textColor: c.foreground },
        readonly: { cursor: 'default', hover: null, active: null },
        disabled: { ...disabled, cursor: 'not-allowed' },
        focused: { focusRing: { ...frame(t), inset: 0 } },
      },
    },
    circle: {
      base: {
        ...disc(d.regular.glyph),
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        bg: c.well,
        borderWidth: t.stroke.hairline,
        borderColor: c.edge,
      },
      densities: { compact: disc(d.compact.glyph) },
      states: {
        checked: { borderColor: c.accent },
        disabled: { borderColor: c.disabled },
      },
      compoundStates: {
        'neutral:checked': { borderColor: c.foreground },
        'info:checked': { borderColor: c.info },
        'success:checked': { borderColor: c.success },
        'warning:checked': { borderColor: c.warning },
        'danger:checked': { borderColor: c.danger },
      },
    },
    dot: {
      base: { ...disc(s.s8), bg: c.accent },
      densities: { compact: disc(s.s6) },
      tones: {
        neutral: { bg: c.foreground },
        info: { bg: c.info },
        success: { bg: c.success },
        warning: { bg: c.warning },
        danger: { bg: c.danger },
      },
    },
    label: {
      base: { textSize: t.fontSize.md, lineHeight: t.lineHeight.body },
      states: { disabled },
    },
    description: {
      base: { textColor: c.muted, textSize: t.fontSize.xs, lineHeight: t.lineHeight.sm },
      states: { disabled },
    },
  };
}
