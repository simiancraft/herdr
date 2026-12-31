import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function button(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s, density: d } = t;
  // Use the verb for meaning. Keep the hairline at the same contrast across a command row.
  const tone = (color: typeof c.accent) => ({ textColor: color });
  const disc = (size: number) => ({ minWidth: size, height: size });
  const primary = (color: typeof c.accent) => ({
    edgeRules: { bottom: { width: t.stroke.strong, color } },
  });
  const icon = { base: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' } as const };
  const quiet = {
    borderColor: c.transparent,
    bg: c.transparent,
    textColor: c.soft,
    hover: { bg: c.hover, borderColor: c.transparent, textColor: c.foreground },
  };
  return {
    root: {
      base: {
        height: d.regular.hitH,
        padding: { x: d.regular.insetX },
        gap: s.s6,
        alignItems: 'center',
        justifyContent: 'center',
        bg: c.plate,
        borderWidth: t.stroke.hairline,
        borderColor: c.rule,
        radius: t.radius.none,
        textColor: c.foreground,
        textSize: t.fontSize.md,
        fontWeight: t.fontWeight.regular,
        lineHeight: t.lineHeight.sm,
        cursor: 'pointer',
        hover: { bg: c.hover, borderColor: c.edge, textColor: c.foreground },
        active: { bg: c.press },
      },
      densities: {
        compact: {
          height: d.compact.hitH,
          padding: { x: d.compact.insetX },
          textSize: t.fontSize.sm,
        },
      },
      sizes: {
        xs: { height: d.compact.hitH, padding: { x: s.s6 }, textSize: t.fontSize.xs },
        sm: { height: d.compact.hitH, padding: { x: s.s8 }, textSize: t.fontSize.sm },
        lg: { height: t.control.lgH, textSize: t.fontSize.title, padding: { x: s.s16 } },
      },
      variants: {
        ghost: { ...quiet, textColor: c.foreground, gap: s.s4 },
        subtle: { ...quiet, bg: c.glass },
        outline: { bg: c.transparent, borderColor: c.edge },
        solid: {
          bg: c.selected,
          borderColor: c.transparent,
          ...primary(c.accent),
          hover: { bg: c.selectedHover },
        },
        danger: { ...tone(c.danger), bg: c.dangerSubtle },
      },
      tones: {
        accent: tone(c.accent),
        info: tone(c.info),
        success: tone(c.success),
        warning: tone(c.warning),
        danger: tone(c.danger),
      },
      compound: {
        'solid:accent': { textColor: c.foreground },
        'solid:success': primary(c.success),
        'solid:warning': primary(c.warning),
        'solid:info': primary(c.info),
        'solid:danger': primary(c.danger),
      },
      states: {
        'icon-only': { padding: 0, width: d.regular.hitH },
        selected: {
          bg: c.selected,
          edgeRules: { left: { width: t.stroke.strong, color: c.accent } },
          hover: { bg: c.selectedHover },
        },
        busy: { cursor: 'default', hover: null, active: null },
        disabled: {
          cursor: 'not-allowed',
          textColor: c.disabled,
          bg: c.well,
          borderColor: c.rule,
          edgeRules: { bottom: null },
        },
        focused: { focusRing: frame(t) },
      },
      compoundStates: {
        'ghost:disabled': { bg: c.transparent, borderColor: c.transparent },
      },
      whenStates: [
        {
          all: ['focused'],
          none: ['selected'],
          variant: 'ghost',
          style: { focusRing: { ...frame(t), inset: 0 } },
        },
        { all: ['icon-only'], density: 'compact', style: { width: d.compact.hitH } },
        { all: ['icon-only'], size: 'lg', style: { width: t.control.lgH } },
        { all: ['icon-only'], size: 'xs', style: { width: d.compact.hitH } },
        { all: ['icon-only'], size: 'sm', style: { width: d.compact.hitH } },
      ],
    },
    leading: {
      base: { ...icon.base, ...disc(d.regular.discSize) },
      // The disc surrounds only the glyph. Its square hit target belongs to the parent.
      densities: { compact: disc(d.compact.discSize), regular: disc(d.regular.discSize) },
      sizes: { xs: disc(d.compact.discSize), sm: disc(d.compact.discSize) },
      variants: {
        ghost: {
          borderWidth: t.stroke.hairline,
          borderColor: c.edge,
          radius: t.radius.pill,
          hover: { borderColor: c.foreground },
        },
      },
      states: { disabled: { borderColor: c.rule }, busy: { hover: null } },
    },
    trailing: icon,
    label: { base: { truncate: true, minWidth: 0 } },
    spinner: pending(t),
  };
}
