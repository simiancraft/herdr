import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame } from './shared.ts';

export function tabs(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    density: { compact, regular },
    space: s,
  } = t;
  const rule = { width: t.stroke.hairline, color: c.rule };
  return {
    root: { base: { width: 'full' } },
    list: {
      base: {
        width: 'full',
        minHeight: regular.rowH,
        alignItems: 'stretch',
        bg: c.glass,
        edgeRules: { bottom: rule },
      },
      densities: { compact: { minHeight: compact.rowH } },
      variants: { vertical: { width: 'auto', edgeRules: { bottom: null, right: rule } } },
    },
    trigger: {
      base: {
        position: 'relative',
        minHeight: regular.rowH,
        padding: { x: s.s8 },
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        textColor: c.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
        hover: { bg: c.hover, textColor: c.foreground },
        active: { bg: c.press },
      },
      densities: { compact: { minHeight: compact.rowH, padding: { x: s.s6 } } },
      variants: { vertical: { justifyContent: 'start' } },
      states: {
        selected: { textColor: c.accent },
        focused: { focusRing: frame(t) },
        disabled: { textColor: c.disabled, cursor: 'not-allowed' },
      },
    },
    indicator: {
      base: {
        transitions: [{ property: 'opacity', duration: t.motion.fastMs, easing: 'ease-out' }],
        position: 'absolute',
        inset: { left: 0, right: 0, bottom: 0 },
        height: s.s8,
        justifyContent: 'center',
        alignItems: 'center',
        textSize: t.fontSize.xs,
        lineHeight: s.s8,
        textColor: c.accent,
        glyph: { text: '▴' },
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: c.accent,
      },
      variants: {
        vertical: {
          inset: { top: 0, bottom: 0, right: 0 },
          width: s.s8,
          height: 'full',
          glyph: { text: '◂' },
          borderWidth: { right: t.stroke.hairline },
        },
      },
    },
    panel: {
      base: {
        minWidth: 0,
        flexGrow: 1,
        padding: { x: s.s8, y: regular.panelPadBottom },
        gap: s.s8,
        bg: c.plate,
        textColor: c.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      densities: { compact: { padding: { x: s.s6, y: compact.panelPadBottom } } },
    },
  };
}
