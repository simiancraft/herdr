import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function toolbar(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { compact, regular },
  } = t;
  const marker = { width: t.stroke.strong, color: c.accent };
  const center = { alignItems: 'center', justifyContent: 'center', flexShrink: 0 } as const;
  return {
    root: {
      base: { padding: s.s8, alignItems: 'center', bg: c.glass },
      densities: { compact: { padding: s.s6 } },
      variants: { vertical: { alignItems: 'stretch' } },
    },
    group: {
      base: { gap: s.s2, alignItems: 'center' },
      variants: { vertical: { alignItems: 'stretch' } },
    },
    separator: {
      base: {
        width: t.stroke.hairline,
        height: regular.discSize,
        margin: { x: s.s8 },
        bg: c.rule,
        flexShrink: 0,
      },
      densities: { compact: { height: compact.discSize } },
      variants: { vertical: { width: 'full', height: t.stroke.hairline, margin: { y: s.s8 } } },
    },
    item: {
      base: {
        ...center,
        minWidth: regular.hitH,
        height: regular.hitH,
        padding: { x: s.s8 },
        gap: s.s6,
        bg: c.transparent,
        textColor: c.soft,
        textSize: t.fontSize.sm,
        cursor: 'pointer',
        hover: { bg: c.hover, textColor: c.foreground },
        active: { bg: c.press },
      },
      densities: {
        compact: { minWidth: compact.hitH, height: compact.hitH, padding: { x: s.s6 }, gap: s.s4 },
      },
      states: {
        'icon-only': { width: regular.hitH, padding: 0 },
        selected: {
          bg: c.selected,
          textColor: c.foreground,
          edgeRules: { bottom: marker },
          hover: { bg: c.selectedHover },
        },
        focused: { focusRing: frame(t) },
        busy: { cursor: 'default', hover: null, active: null },
        disabled: { cursor: 'not-allowed', textColor: c.disabled },
      },
      compoundStates: {
        'compact:icon-only': { width: compact.hitH },
        'vertical:selected': { edgeRules: { bottom: null, left: marker } },
      },
    },
    icon: {
      base: { ...center, minWidth: t.control.iconSm, textSize: regular.glyph },
      densities: { compact: { textSize: compact.glyph } },
    },
    label: { base: { truncate: true, minWidth: 0 } },
    spinner: pending(t),
  };
}
