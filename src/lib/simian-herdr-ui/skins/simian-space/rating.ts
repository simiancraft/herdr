import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function rating(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    density: { compact, regular },
    space: s,
  } = t;
  const cell = (size: number) => ({ width: size, height: size });
  const passive = { cursor: 'default', hover: null, active: null } as const;
  const target = {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    cursor: 'pointer',
    hover: { bg: c.hover, textColor: c.foreground },
    active: { bg: c.press, textColor: c.accent },
  } as const;
  const interaction = {
    readonly: passive,
    busy: passive,
    focused: { focusRing: frame(t) },
    disabled: { cursor: 'not-allowed', textColor: c.disabled },
  } as const;
  return {
    root: { base: { gap: s.s8, alignItems: 'center' } },
    marks: { base: { gap: s.s2, alignItems: 'center', flexShrink: 0 } },
    mark: {
      base: { ...target, ...cell(regular.hitH) },
      densities: { compact: cell(compact.hitH) },
      states: { ...interaction, active: { bg: c.selected } },
    },
    glyph: {
      base: {
        alignItems: 'center',
        justifyContent: 'center',
        textSize: regular.glyph,
        textColor: c.edge,
      },
      densities: { compact: { textSize: compact.glyph } },
      states: {
        selected: { textColor: c.foreground },
        highlighted: { textColor: c.accent },
        disabled: { textColor: c.disabled },
      },
      whenStates: [{ all: ['selected', 'disabled'], style: { textColor: c.soft } }],
    },
    caption: {
      base: {
        minWidth: s.s32 + s.s16,
        flexShrink: 0,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        textColor: c.foreground,
      },
      states: { highlighted: { textColor: c.accent } },
    },
    clear: {
      base: {
        ...target,
        height: regular.hitH,
        padding: { x: s.s8 },
        textSize: t.fontSize.sm,
        textColor: c.soft,
      },
      densities: { compact: { height: compact.hitH } },
      states: interaction,
    },
    spinner: pending(t),
  };
}
