import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function pagination(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { compact, regular },
  } = t;
  const center = { alignItems: 'center', justifyContent: 'center', flexShrink: 0 } as const;
  const disabled = { textColor: c.disabled };
  const target = {
    ...center,
    height: regular.hitH,
    bg: c.plate,
    textColor: c.soft,
    cursor: 'pointer',
    hover: { bg: c.hover, textColor: c.foreground },
    active: { bg: c.press },
  } as const;
  const states = {
    focused: { focusRing: frame(t) },
    disabled: { ...disabled, cursor: 'not-allowed' },
  } as const;
  const arrow = {
    base: {
      ...target,
      width: regular.hitH,
      textSize: t.fontSize.lg,
      borderWidth: t.stroke.hairline,
      borderColor: c.rule,
    },
    densities: { compact: { width: compact.hitH, height: compact.hitH } },
    states,
  };
  const densities = { compact: { height: compact.hitH } };
  return {
    root: { base: { alignItems: 'center', gap: s.s4, textSize: t.fontSize.sm } },
    previous: arrow,
    next: arrow,
    caption: {
      base: {
        ...center,
        minWidth: s.s32 * 2 + s.s16,
        height: regular.hitH,
        bg: c.glass,
        textColor: c.soft,
      },
      densities,
      states: { disabled },
    },
    current: {
      base: {
        minWidth: s.s16,
        justifyContent: 'end',
        textColor: c.foreground,
        fontWeight: t.fontWeight.semibold,
      },
      states: { disabled },
    },
    total: { base: { textColor: c.soft }, states: { disabled } },
    list: { base: { alignItems: 'center', gap: s.s2 } },
    page: {
      base: {
        ...target,
        minWidth: regular.hitH,
        padding: { x: s.s4 },
        borderWidth: t.stroke.hairline,
        borderColor: c.rule,
        hover: { bg: c.hover, textColor: c.foreground, borderColor: c.accent },
      },
      densities: { compact: { minWidth: compact.hitH, height: compact.hitH } },
      states: {
        ...states,
        selected: {
          bg: c.selected,
          borderColor: c.accent,
          textColor: c.foreground,
          hover: { bg: c.selectedHover },
          edgeRules: { bottom: { width: t.stroke.strong, color: c.accent } },
        },
      },
    },
    ellipsis: {
      base: { ...center, minWidth: s.s16, height: regular.hitH, textColor: c.dim },
      densities,
    },
    spinner: pending(t),
  };
}
