import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function toggle(t: KitTokens): ComponentSkinParts {
  const { colors: c, density: d, space: s } = t;
  const latched = {
    bg: c.selected,
    textColor: c.foreground,
    edgeRules: { bottom: { width: t.stroke.strong, color: c.accent } },
    hover: { bg: c.selectedHover },
  };
  const held = { bg: c.press, textColor: c.foreground };
  const glyph = (size: number) => ({ width: size, height: size, textSize: size, glyph: { size } });
  const lit = { glyph: { color: c.foreground } };
  return {
    root: {
      base: {
        position: 'relative',
        height: d.regular.hitH,
        padding: { x: d.regular.insetX },
        gap: s.s6,
        alignItems: 'center',
        justifyContent: 'center',
        radius: t.radius.none,
        bg: c.plate,
        textColor: c.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: { bg: c.hover, textColor: c.foreground },
        active: held,
      },
      variants: {
        outline: { borderWidth: t.stroke.hairline, borderColor: c.edge },
        subtle: { bg: c.glass },
      },
      densities: {
        compact: { height: d.compact.hitH, padding: { x: d.compact.insetX }, gap: s.s4 },
      },
      sizes: {
        xs: { height: d.compact.hitH, textSize: t.fontSize.xs },
        sm: { height: d.compact.hitH },
        lg: { height: t.control.lgH, textSize: t.fontSize.md },
      },
      states: {
        'icon-only': { width: d.regular.hitH, padding: 0 },
        selected: latched,
        pressed: latched,
        active: held,
        busy: { cursor: 'default', hover: null, active: null },
        disabled: { cursor: 'not-allowed', bg: c.plate, textColor: c.disabled },
        focused: { focusRing: frame(t) },
      },
      whenStates: [
        { all: ['icon-only'], density: 'compact', style: { width: d.compact.hitH } },
        { all: ['icon-only'], size: 'xs', style: { width: d.compact.hitH } },
        { all: ['icon-only'], size: 'sm', style: { width: d.compact.hitH } },
        { all: ['icon-only'], size: 'lg', style: { width: t.control.lgH } },
        { all: ['pressed', 'active'], none: ['disabled', 'busy'], style: held },
        { all: ['pressed', 'busy'], style: { hover: null } },
      ],
    },
    glyph: {
      base: {
        ...glyph(d.regular.glyph),
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
      },
      densities: { compact: glyph(d.compact.glyph) },
      sizes: {
        xs: glyph(t.control.iconXs),
        sm: glyph(t.control.iconSm),
        md: glyph(t.control.iconMd),
        lg: glyph(t.control.iconLg),
      },
      states: {
        selected: lit,
        pressed: lit,
        active: lit,
        disabled: { glyph: { color: c.disabled } },
      },
      whenStates: [{ all: ['icon-only', 'busy'], style: { opacity: 0 } }],
    },
    label: { base: { truncate: true, minWidth: 0 } },
    mark: {
      base: {
        position: 'absolute',
        inset: { left: 0, right: 0, bottom: 0 },
        height: t.stroke.strong,
        bg: c.accent,
      },
    },
    spinner: {
      ...pending(t),
      states: {
        'icon-only': {
          position: 'absolute',
          inset: { left: 0, right: 0, top: 0, bottom: 0 },
          alignItems: 'center',
          justifyContent: 'center',
        },
      },
    },
  };
}
