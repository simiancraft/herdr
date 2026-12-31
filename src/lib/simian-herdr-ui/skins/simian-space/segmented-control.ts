import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame } from './shared.ts';

export function segmentedControl(t: KitTokens): ComponentSkinParts {
  const { colors: c, density: d, space: s } = t;
  return {
    root: {
      base: {
        height: d.regular.hitH,
        alignItems: 'stretch',
        bg: c.plate,
        radius: t.radius.none,
        overflowHidden: true,
      },
      densities: { compact: { height: d.compact.hitH } },
      sizes: {
        xs: { height: d.compact.hitH },
        sm: { height: d.compact.hitH },
        lg: { height: t.control.lgH },
      },
    },
    segment: {
      base: {
        height: 'full',
        minWidth: 0,
        padding: { x: d.regular.insetX },
        gap: s.s4,
        alignItems: 'center',
        justifyContent: 'center',
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        textColor: c.soft,
        cursor: 'pointer',
        hover: { bg: c.hover, textColor: c.foreground },
        active: { bg: c.press, textColor: c.foreground },
      },
      densities: { compact: { padding: { x: d.compact.insetX } } },
      sizes: {
        xs: { padding: { x: s.s6 }, textSize: t.fontSize.xs },
        sm: { padding: { x: s.s8 }, textSize: t.fontSize.xs },
        lg: { padding: { x: s.s16 }, textSize: t.fontSize.md },
      },
      states: {
        selected: {
          bg: c.selected,
          textColor: c.foreground,
          edgeRules: { bottom: { width: t.stroke.strong, color: c.accent } },
          hover: { bg: c.selectedHover },
        },
        readonly: { cursor: 'default', hover: null, active: null },
        disabled: { bg: c.transparent, textColor: c.disabled, cursor: 'not-allowed' },
        focused: { focusRing: frame(t) },
      },
    },
    glyph: {
      base: {
        transitions: [{ property: 'top', duration: t.motion.fastMs, easing: 'ease-out' }],
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
      },
    },
    label: {
      base: {
        transitions: [{ property: 'top', duration: t.motion.fastMs, easing: 'ease-out' }],
        minWidth: 0,
        truncate: true,
      },
    },
    divider: {
      base: { width: t.stroke.hairline, height: 'full', bg: c.rule, flexShrink: 0 },
    },
  };
}
