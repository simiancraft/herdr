import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame } from './shared.ts';

export function breadcrumb(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    density: { compact, regular },
    space: s,
  } = t;
  const row = { alignItems: 'center', minWidth: 0, gap: s.s4 } as const;
  const cell = { minHeight: regular.hitH, padding: { x: s.s6 }, alignItems: 'center' } as const;
  const densities = { compact: { minHeight: compact.hitH, padding: { x: s.s4 } } };
  const disabled = { textColor: c.disabled };
  return {
    root: {
      base: {
        width: 'full',
        minWidth: 0,
        bg: c.plate,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
      },
    },
    list: { base: { ...row, width: 'full', overflowHidden: true } },
    item: {
      base: { ...row, flexShrink: 1 },
      variants: { current: { flexShrink: 0 }, ellipsis: { flexShrink: 0 } },
    },
    link: {
      base: {
        ...cell,
        minWidth: 0,
        truncate: 'end',
        overflowHidden: true,
        cursor: 'pointer',
        textColor: c.soft,
        hover: { bg: c.hover, textColor: c.foreground },
        active: { bg: c.press },
      },
      densities,
      states: {
        focused: { focusRing: frame(t) },
        disabled: { ...disabled, cursor: 'not-allowed' },
      },
    },
    ellipsis: { base: { ...cell, flexShrink: 0, textColor: c.muted }, densities },
    divider: { base: { flexShrink: 0, textColor: c.muted, textSize: t.control.iconXs } },
    current: {
      base: { ...cell, flexShrink: 0, textColor: c.foreground },
      densities,
      states: { disabled },
    },
  };
}
