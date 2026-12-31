import type { ComponentSkinParts } from '../contract.ts';
import { type KitTokens, READOUT_FONT } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function collapsible(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    density: { compact, regular },
    space: s,
  } = t;
  const disabled = { textColor: c.disabled };
  return {
    root: { base: { width: 'full' } },
    trigger: {
      base: {
        width: 'full',
        minHeight: regular.hitH,
        padding: { x: regular.rowInsetX },
        alignItems: 'center',
        gap: s.s8,
        cursor: 'pointer',
        bg: c.plate,
        textColor: c.foreground,
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
        fontWeight: t.fontWeight.medium,
        hover: { bg: c.hover },
        active: { bg: c.press },
      },
      densities: {
        compact: {
          minHeight: compact.hitH,
          padding: { x: compact.rowInsetX },
          textSize: t.fontSize.md,
        },
      },
      states: {
        open: { edgeRules: { bottom: { width: t.stroke.hairline, color: c.rule } } },
        focused: { focusRing: frame(t) },
        busy: { hover: null, active: null, cursor: 'default' },
        disabled: { ...disabled, cursor: 'not-allowed' },
      },
    },
    title: { base: { minWidth: 0, flexGrow: 1, truncate: true } },
    count: {
      base: { fontFamily: READOUT_FONT, flexShrink: 0, textColor: c.soft, textSize: t.fontSize.sm },
      states: { disabled },
    },
    spinner: pending(t),
    chevron: {
      base: {
        flexShrink: 0,
        width: regular.indicator,
        textSize: regular.indicator,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: c.soft,
        glyph: { orientation: 'right', text: '▸' },
      },
      densities: { compact: { width: compact.indicator, textSize: compact.indicator } },
      states: {
        open: { glyph: { orientation: 'down', text: '▾' }, textColor: c.foreground },
        disabled,
      },
    },
    body: {
      base: {
        width: 'full',
        padding: regular.rowInsetX,
        gap: s.s6,
        bg: c.glass,
        textColor: c.soft,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: { compact: { padding: compact.rowInsetX } },
      states: {
        closed: { height: 0, padding: 0, overflowHidden: true, opacity: t.opacity.transparent },
        disabled,
      },
    },
  };
}
