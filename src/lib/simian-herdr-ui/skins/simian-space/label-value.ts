import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { pending } from './shared.ts';

export function labelValue(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s, density: d } = t;
  const glyph = (size: number) => ({ width: size, height: size, lineHeight: size });
  const secondary = { disabled: { textColor: c.muted } };
  const tones = {
    accent: { textColor: c.accent },
    info: { textColor: c.info },
    success: { textColor: c.success },
    warning: { textColor: c.warning },
    danger: { textColor: c.danger },
  };
  const group = { minWidth: 0, alignItems: 'center', gap: s.s4 } as const;
  return {
    root: {
      base: {
        width: 'full',
        minHeight: d.regular.hitH,
        padding: { x: d.regular.rowInsetX, y: s.s4 },
        alignItems: 'center',
        justifyContent: 'between',
        gap: s.s8,
      },
      densities: {
        compact: {
          minHeight: d.compact.hitH,
          padding: { x: d.compact.rowInsetX, y: s.s2 },
          gap: s.s6,
        },
      },
      variants: { stacked: { alignItems: 'stretch', justifyContent: 'start', gap: s.s2 } },
    },
    labelGroup: {
      base: { ...group, flexShrink: 0 },
      variants: { stacked: { width: 'full', flexShrink: 1 } },
    },
    glyph: {
      base: {
        ...glyph(d.regular.glyph),
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: c.soft,
        textSize: t.fontSize.sm,
      },
      densities: { compact: { ...glyph(d.compact.glyph), textSize: t.fontSize.xs } },
      tones,
      states: secondary,
    },
    caption: {
      base: {
        minWidth: 0,
        truncate: true,
        textColor: c.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        fontWeight: t.fontWeight.medium,
      },
      states: secondary,
    },
    valueGroup: {
      base: { ...group, flexGrow: 1, flexShrink: 1, justifyContent: 'end' },
      variants: { stacked: { width: 'full', flexGrow: 0, justifyContent: 'start' } },
    },
    value: {
      base: {
        minWidth: 0,
        flexShrink: 1,
        truncate: true,
        textColor: c.foreground,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
      },
      tones,
      states: { disabled: { textColor: c.foreground } },
    },
    unit: {
      base: {
        flexShrink: 0,
        textColor: c.soft,
        textSize: t.fontSize.xs,
        lineHeight: t.lineHeight.sm,
      },
      variants: { inline: { minWidth: s.s32 + s.s4 } },
      states: secondary,
    },
    spinner: pending(t),
  };
}
